"""#34 installer PR1: comprehensive auto-provision manifest builder.

PR4 adds the optional per-model VS mirror stanza (Cloudflare R2 fallback):
license-gated, https-only, per-file sha256 mandatory - all fail closed.
"""
import json
import pathlib
import sys

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.licenses import STABILITY_ATTRIBUTION, classify_license  # noqa: E402
from foundry.provisioning import (  # noqa: E402
    CATALOG_PATH,
    EXCLUDED_NON_COMMERCIAL,
    OVERRIDES_PATH,
    build_provision_manifest,
    load_provision_manifest,
)

MANIFEST = load_provision_manifest()
AUTO_IDS = {e["id"] for e in MANIFEST["auto_set"]}
MANUAL_IDS = {e["id"] for e in MANIFEST["manual_only"]}


def _entry(model_id):
    return next(e for e in MANIFEST["auto_set"] if e["id"] == model_id)


def test_flux_non_commercial_family_is_excluded_never_auto():
    for model_id in EXCLUDED_NON_COMMERCIAL:
        assert model_id not in AUTO_IDS
        assert model_id in MANIFEST["excluded_non_commercial"]


def test_every_auto_entry_is_redistributable_with_a_verifiable_source():
    # The one exception is the reasoned non-commercial allowlist: downloaded
    # from upstream on the user's behalf, never bundled, never mirrored.
    for entry in MANIFEST["auto_set"]:
        info = classify_license(entry["license"])
        if entry.get("non_commercial"):
            assert info.category == "non-commercial", entry["id"]
            assert info.redistributable is False, entry["id"]
        else:
            assert info.redistributable is True, entry["id"]
        source = entry["source"]
        if source["kind"] == "url":
            # A CDN redirect's only integrity anchor is the pinned sha256.
            assert source["sha256"], f"{entry['id']} direct URL needs sha256"
        else:
            assert source["kind"] == "hf"
            assert source["repo_id"], entry["id"]
            assert source["revision"], entry["id"]


def test_sd_1_5_is_repinned_off_the_deleted_runwayml_repo():
    source = _entry("sd-1-5")["source"]
    assert source["repo_id"] == "stable-diffusion-v1-5/stable-diffusion-v1-5"
    assert "runwayml" not in source["repo_id"]


def test_animatediff_resolves_to_the_adapter_weights_not_the_base_repo():
    # The catalog's repo_id is the (dead) base SD1.5 repo; the real motion
    # module lives in aux_repo_id.
    source = _entry("animatediff")["source"]
    assert source["repo_id"] == "guoyww/animatediff-motion-adapter-v1-5-2"
    assert "runwayml" not in source["repo_id"]


def test_stability_community_models_carry_the_attribution():
    for model_id in ("sd3.5-large", "svd"):
        assert _entry(model_id)["attribution"] == STABILITY_ATTRIBUTION


def test_direct_url_edit_models_carry_the_catalog_sha256():
    source = _entry("edit-u2net")["source"]
    assert source["kind"] == "url"
    assert len(source["sha256"]) == 64  # a real hex digest, not a placeholder


def test_flux_schnell_apache_is_included():
    # The bundlable FLUX - Apache-2.0, not the non-commercial dev family.
    assert "flux-schnell" in AUTO_IDS


def test_verified_permissive_records_are_promoted_into_the_auto_set():
    # MiDaS (MIT), NormalBae (OpenRAIL-M pack), CLIP ViT-L (OpenAI MIT) had a
    # blank catalog license; known_licenses resolves them into the auto-set.
    for model_id in (
        "annotator-midas",
        "annotator-normalbae",
        "ip-adapter-encoder-clip-vit-l",
    ):
        assert model_id in AUTO_IDS
        assert model_id not in MANUAL_IDS


def test_ltx_video_stays_manual_only():
    # LTX-Video (research-only free tier) is not on the non-commercial
    # allowlist, so it stays a Foundry-manual install.
    assert MANUAL_IDS == {"ltx-video"}, MANUAL_IDS
    assert "ltx-video" not in AUTO_IDS


def test_openpose_annotator_joins_the_full_install_marked_non_commercial():
    # Product decision 2026-12-21: "Install everything" downloads the OpenPose
    # annotator from its upstream on the user's behalf. Its CMU license stays
    # non-commercial and non-redistributable, so it is flagged, extended-only
    # and never mirrored.
    entry = _entry("annotator-openpose")
    assert entry["non_commercial"] is True
    assert entry["license"] == "openpose-cmu-noncommercial"
    assert entry["license_category"] == "non-commercial"
    assert entry["tier"] == "extended"
    assert "mirror" not in entry
    assert entry["source"]["kind"] == "hf"
    assert entry["source"]["repo_id"] == "lllyasviel/Annotators"
    assert classify_license(entry["license"]).redistributable is False


def test_only_the_reasoned_allowlist_carries_the_non_commercial_flag():
    with open(OVERRIDES_PATH, "r", encoding="utf-8") as handle:
        allowlist = json.load(handle)["non_commercial_auto"]
    assert set(allowlist) == {"annotator-openpose"}
    for reason in allowlist.values():
        assert isinstance(reason, str) and reason.strip()
    flagged = {e["id"] for e in MANIFEST["auto_set"] if e.get("non_commercial")}
    assert flagged == set(allowlist)
    for entry in MANIFEST["auto_set"]:
        if entry["id"] not in flagged:
            assert "non_commercial" not in entry, entry["id"]


def test_total_size_is_in_a_sane_comprehensive_range():
    gb = MANIFEST["total_approx_bytes"] / (1024 ** 3)
    assert 30 < gb < 200, f"comprehensive auto-set is {gb:.1f} GB"


def test_every_catalog_record_is_accounted_for():
    with open(CATALOG_PATH, "r", encoding="utf-8") as handle:
        catalog = json.load(handle)
    catalog_ids = {
        v["id"] for v in catalog.values()
        if isinstance(v, dict) and "id" in v
    }
    # Manifest-only extras (the retrieval embedder) are not catalog models.
    catalog_auto = AUTO_IDS - {e["id"] for e in MANIFEST["auto_set"] if e.get("manifest_only")}
    classified = catalog_auto | MANUAL_IDS | set(MANIFEST["excluded_non_commercial"])
    assert catalog_ids == classified, catalog_ids ^ classified


def test_builder_is_deterministic():
    with open(CATALOG_PATH, "r", encoding="utf-8") as handle:
        catalog = json.load(handle)
    overrides = {"repin": {"sd-1-5": {
        "repo_id": "stable-diffusion-v1-5/stable-diffusion-v1-5",
        "revision": "main"}}}
    first = build_provision_manifest(catalog, overrides)
    second = build_provision_manifest(catalog, overrides)
    assert json.dumps(first, sort_keys=True) == json.dumps(second, sort_keys=True)


# -- PR4: VS mirror stanzas ---------------------------------------------------

_MIRROR_CATALOG = {
    "sd-1-5": {
        "id": "sd-1-5",
        "name": "Stable Diffusion 1.5",
        "artifact_type": "checkpoint",
        "license": "creativeml-openrail-m",
        "repo_id": "stable-diffusion-v1-5/stable-diffusion-v1-5",
        "size": "~4.3 GB",
    },
    "annotator-openpose": {
        "id": "annotator-openpose",
        "name": "OpenPose Annotator",
        "artifact_type": "annotator",
        "license": "openpose-cmu-noncommercial",
        "repo_id": "lllyasviel/Annotators",
        "size": "~1 GB",
    },
}

_GOOD_MIRROR = {
    "base_url": "https://models.vision-studio-x.com/sd-1-5",
    "files": [
        {
            "name": "v1-5-pruned-emaonly.safetensors",
            "sha256": "a" * 64,
            "bytes": 4265146304,
        }
    ],
}


def test_mirror_stanza_is_emitted_verbatim_for_a_redistributable_entry():
    manifest = build_provision_manifest(
        _MIRROR_CATALOG, {"mirrors": {"sd-1-5": _GOOD_MIRROR}}
    )
    entry = next(e for e in manifest["auto_set"] if e["id"] == "sd-1-5")
    assert entry["mirror"]["base_url"] == "https://models.vision-studio-x.com/sd-1-5"
    assert entry["mirror"]["files"] == _GOOD_MIRROR["files"]


def test_entries_without_a_mirror_override_carry_no_mirror_key():
    manifest = build_provision_manifest(_MIRROR_CATALOG, {})
    entry = next(e for e in manifest["auto_set"] if e["id"] == "sd-1-5")
    assert "mirror" not in entry


def test_mirror_for_a_non_redistributable_model_is_refused():
    # Hosting weights on the VS mirror IS redistribution - the same legal
    # boundary as bundling. OpenPose is CMU non-commercial (manual_only).
    with pytest.raises(ValueError, match="annotator-openpose"):
        build_provision_manifest(
            _MIRROR_CATALOG, {"mirrors": {"annotator-openpose": _GOOD_MIRROR}}
        )


def test_mirror_file_without_sha256_is_refused():
    mirror = {
        "base_url": "https://models.vision-studio-x.com/sd-1-5",
        "files": [{"name": "model.safetensors", "bytes": 10}],
    }
    with pytest.raises(ValueError, match="sha256"):
        build_provision_manifest(_MIRROR_CATALOG, {"mirrors": {"sd-1-5": mirror}})


def test_mirror_base_url_must_be_https():
    mirror = dict(_GOOD_MIRROR, base_url="http://models.vision-studio-x.com/sd-1-5")
    with pytest.raises(ValueError, match="https"):
        build_provision_manifest(_MIRROR_CATALOG, {"mirrors": {"sd-1-5": mirror}})


def test_mirror_file_names_refuse_traversal_and_absolute_paths():
    for name in ("../evil.bin", "/etc/passwd", "C:/evil.bin", "a\\b.bin"):
        mirror = {
            "base_url": "https://models.vision-studio-x.com/sd-1-5",
            "files": [{"name": name, "sha256": "b" * 64, "bytes": 10}],
        }
        with pytest.raises(ValueError, match="file name"):
            build_provision_manifest(_MIRROR_CATALOG, {"mirrors": {"sd-1-5": mirror}})


def test_shipping_manifest_carries_the_sd15_mirror():
    # R2 mirror go-live 2026-07-11 (docs/R2-DELIVERY.md section 5): sd-1-5 -
    # the once-deleted runwayml upstream - is the first mirrored model. The
    # hash is the canonical v1-5-pruned-emaonly.safetensors digest, computed
    # from the uploaded file (never fabricated).
    mirrored = {e["id"]: e["mirror"] for e in MANIFEST["auto_set"] if "mirror" in e}
    assert set(mirrored) == {"sd-1-5"}
    sd15 = mirrored["sd-1-5"]
    # The custom domain serves the bucket ROOT, so the models/ key prefix is
    # part of the URL path (verified live: HEAD 200, exact byte length).
    assert sd15["base_url"] == "https://models.vision-studio-x.com/models/sd-1-5"
    assert sd15["files"] == [{
        "name": "v1-5-pruned-emaonly.safetensors",
        "sha256": "6ce0161689b3853acaa03779ec93eafe75a02f4ced659bee03f50797806fa2fa",
        "bytes": 4265146304,
    }]


# -- Non-commercial auto-provision allowlist (2026-12-21) ----------------------
# A non-redistributable model enters the auto-set only through an explicit,
# reasoned ``non_commercial_auto`` entry: downloaded from its upstream on the
# user's behalf, extended tier only, never mirrored. Everything else stays
# fail-closed.

_NC_REASON = "CMU non-commercial; user-initiated upstream download only."

_NC_CATALOG = {
    "sd-1-5": _MIRROR_CATALOG["sd-1-5"],
    "annotator-openpose": _MIRROR_CATALOG["annotator-openpose"],
    "annotator-mystery": {
        "id": "annotator-mystery",
        "name": "Mystery Annotator",
        "artifact_type": "annotator",
        "license": None,
        "repo_id": "o/mystery",
        "size": "~1 GB",
    },
    "flux-dev": {
        "id": "flux-dev",
        "name": "FLUX.1 [dev]",
        "artifact_type": "diffusers-pipeline",
        "license": "flux-1-dev-non-commercial",
        "repo_id": "black-forest-labs/FLUX.1-dev",
        "size": "~23 GB",
    },
}


def _nc(**allowlist):
    return {"non_commercial_auto": allowlist or {"annotator-openpose": _NC_REASON}}


def test_without_the_allowlist_a_non_commercial_model_stays_manual_only():
    manifest = build_provision_manifest(_NC_CATALOG, {})
    assert "annotator-openpose" in {e["id"] for e in manifest["manual_only"]}
    assert "annotator-openpose" not in {e["id"] for e in manifest["auto_set"]}


def test_an_allowlisted_non_commercial_model_joins_the_extended_tier_flagged():
    manifest = build_provision_manifest(_NC_CATALOG, _nc())
    entry = next(e for e in manifest["auto_set"] if e["id"] == "annotator-openpose")
    assert entry["non_commercial"] is True
    assert entry["license_category"] == "non-commercial"
    assert entry["tier"] == "extended"
    assert "annotator-openpose" not in {e["id"] for e in manifest["manual_only"]}
    # Other members carry no flag at all.
    sd15 = next(e for e in manifest["auto_set"] if e["id"] == "sd-1-5")
    assert "non_commercial" not in sd15


def test_non_commercial_allowlist_refuses_a_mirror_stanza():
    # Hosting non-redistributable weights on the VS mirror is redistribution,
    # allowlisted or not.
    overrides = {**_nc(), "mirrors": {"annotator-openpose": _GOOD_MIRROR}}
    with pytest.raises(ValueError, match="annotator-openpose"):
        build_provision_manifest(_NC_CATALOG, overrides)


def test_non_commercial_allowlist_refuses_the_core_tier():
    overrides = {**_nc(), "tiers": {"core": ["sd-1-5", "annotator-openpose"]}}
    with pytest.raises(ValueError, match="core"):
        build_provision_manifest(_NC_CATALOG, overrides)


def test_non_commercial_allowlist_refuses_an_unknown_license():
    with pytest.raises(ValueError, match="annotator-mystery"):
        build_provision_manifest(_NC_CATALOG, _nc(**{"annotator-mystery": _NC_REASON}))


def test_non_commercial_allowlist_refuses_a_license_that_is_not_non_commercial():
    # A redistributable model has no business on a non-commercial allowlist.
    with pytest.raises(ValueError, match="sd-1-5"):
        build_provision_manifest(_NC_CATALOG, _nc(**{"sd-1-5": _NC_REASON}))


def test_non_commercial_allowlist_refuses_the_flux_dev_family():
    # FLUX.1 [dev] stays Foundry-manual: the user accepts its gate and terms.
    with pytest.raises(ValueError, match="flux-dev"):
        build_provision_manifest(_NC_CATALOG, _nc(**{"flux-dev": _NC_REASON}))


def test_non_commercial_allowlist_refuses_an_id_outside_the_catalog():
    with pytest.raises(ValueError, match="no-such-model"):
        build_provision_manifest(_NC_CATALOG, _nc(**{"no-such-model": _NC_REASON}))


def test_non_commercial_allowlist_entry_needs_a_reason():
    for reason in ("", "   ", None, 42):
        with pytest.raises(ValueError, match="reason"):
            build_provision_manifest(
                _NC_CATALOG, {"non_commercial_auto": {"annotator-openpose": reason}})
