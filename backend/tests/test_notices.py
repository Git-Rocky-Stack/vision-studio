"""#34 installer PR1: THIRD-PARTY-LICENSES generation + drift guard."""
import pathlib
import sys

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from foundry.notices import (  # noqa: E402
    NOTICES_PATH,
    build_notices,
    render_notices,
)
from foundry.provisioning import load_provision_manifest  # noqa: E402

RENDERED = build_notices()


def test_every_auto_set_model_is_listed():
    manifest = load_provision_manifest()
    for entry in manifest["auto_set"]:
        assert entry["id"] in RENDERED, entry["id"]
        assert entry["name"] in RENDERED, entry["name"]


def test_stability_attribution_is_surfaced():
    assert "## Required Attributions" in RENDERED
    assert "Powered by Stability AI" in RENDERED


def test_models_are_described_as_provisioned_not_bundled():
    # Weights never ship inside an installer (electron-builder.yml excludes
    # backend/models/**); the auto-set downloads on first run through the
    # consent-gated provisioner. The heading must say so.
    assert "## Provisioned AI Models" in RENDERED
    assert "Bundled AI Models" not in RENDERED


def test_runtime_dependencies_are_listed():
    assert "## Bundled Runtime Dependencies" in RENDERED
    assert "PyTorch" in RENDERED
    assert "Electron" in RENDERED


def test_a_permissive_only_manifest_omits_the_attribution_section():
    fake = {"auto_set": [{
        "id": "demo", "name": "Demo Model", "license": "mit", "attribution": None,
    }]}
    texts = {"mit": {"name": "MIT License", "url": "https://opensource.org/license/mit"}}
    out = render_notices(fake, texts, {"python": [], "javascript": []})
    assert "Required Attributions" not in out
    assert "Demo Model" in out


def test_committed_notices_match_a_fresh_render():
    # Drift guard: regenerate with `python -m foundry.notices` after any manifest
    # / license-data change. Text-mode read normalizes CRLF so the compare is
    # line-ending agnostic.
    committed = pathlib.Path(NOTICES_PATH).read_text(encoding="utf-8")
    assert committed == RENDERED, (
        "THIRD-PARTY-LICENSES.md is stale - run `python -m foundry.notices`")


def test_preamble_points_at_the_license_file_that_actually_ships():
    # The notices doc is the one licence file inside every installer, and its
    # first line tells the reader where Vision Studio's own MIT terms live. It
    # named `LICENSE.txt`, a duplicate that no longer exists and was never
    # packaged - so the pointer resolved to nothing on a user's machine.
    preamble = RENDERED.split("## ", 1)[0]
    assert "`LICENSE`" in preamble
    # Scoped to the preamble on purpose: several third-party entries link to a
    # LICENSE.txt in someone else's repository, and those are correct.
    assert "LICENSE.txt" not in preamble


def test_shipped_license_file_exists_at_the_named_path():
    repo_root = pathlib.Path(NOTICES_PATH).parent
    assert (repo_root / "LICENSE").is_file()


CMU_OPENPOSE_LICENSE = (
    "https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE")


def _section(markdown, heading):
    """Body of one ``## `` section, up to the next ``## `` heading."""
    return markdown.split(f"## {heading}\n", 1)[1].split("\n## ", 1)[0]


def test_preamble_no_longer_says_openpose_is_not_provisioned():
    # The full install now downloads the OpenPose annotator from upstream;
    # the "not bundled, Foundry-only" sentence names what still is.
    preamble = RENDERED.split("## ", 1)[0]
    assert "OpenPose" not in preamble
    assert "LTX-Video" in preamble


def test_openpose_is_listed_with_its_cmu_license():
    provisioned = _section(RENDERED, "Provisioned AI Models")
    line = next(l for l in provisioned.splitlines() if "`annotator-openpose`" in l)
    assert CMU_OPENPOSE_LICENSE in line


def test_non_commercial_section_names_openpose_and_says_so_plainly():
    section = _section(RENDERED, "Non-commercial use only")
    assert "OpenPose" in section
    assert CMU_OPENPOSE_LICENSE in section
    assert "non-commercial purposes only" in section
    assert "commercial use requires a license from Carnegie Mellon University" in section


def test_non_commercial_section_stays_inside_the_about_screen_grammar():
    # src/features/licenses/parseLicensesMarkdown.ts understands h1-h3, "- "
    # items, **bold**, [text](url), `code` and plain paragraphs - nothing else
    # (no tables, quotes, nested lists or raw HTML), and the app ships no
    # em or en dashes.
    section = _section(RENDERED, "Non-commercial use only")
    for line in filter(None, (l.strip() for l in section.splitlines())):
        assert not line.startswith((">", "|", "*", "+", "<", "1.", "####")), line
        assert "\u2014" not in line and "\u2013" not in line, line


def test_a_manifest_without_non_commercial_entries_omits_that_section():
    fake = {"auto_set": [{
        "id": "demo", "name": "Demo Model", "license": "mit", "attribution": None,
    }]}
    texts = {"mit": {"name": "MIT License", "url": "https://opensource.org/license/mit"}}
    out = render_notices(fake, texts, {"python": [], "javascript": []})
    assert "Non-commercial use only" not in out
