"""Prompt weight syntax: parsing, and the text each engine gets. No torch."""
import json
import pathlib
import sys

import pytest

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.comfy_workflows import build_image_workflow  # noqa: E402
from utils.prompt_weights import comfy_prompt, parse_prompt_weights, plain_prompt  # noqa: E402

# Shared with the editor's parser (src/utils/promptTokenizer.test.ts).
CASES = json.loads(
    (BACKEND_ROOT.parent / "tests" / "fixtures" / "prompt-weight-cases.json").read_text("utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_parses_like_the_editor(case):
    parsed = [[segment.text, segment.weight] for segment in parse_prompt_weights(case["raw"])]
    assert parsed == case["segments"]


def test_empty_prompt_has_no_segments():
    assert parse_prompt_weights("") == []
    assert plain_prompt("") == ("", [])


def test_plain_prompt_drops_the_marks_and_weighs_every_character():
    text, weights = plain_prompt("a (red:1.4) door")
    assert text == "a red door"
    assert weights == [1.0] * 2 + [1.4] * 3 + [1.0] * 5


def test_a_weighted_part_of_a_word_stays_a_token_of_its_own():
    # "cats" would be one token, with one weight. ComfyUI also splits here.
    text, weights = plain_prompt("(cat:1.3)s")
    assert text == "cat s"
    assert weights == [1.3] * 3 + [1.0] * 2


@pytest.mark.parametrize("raw, expected", [
    ("a red door", "a red door"),
    ("a (red:1.4) door", "a (red:1.4) door"),
    ("((red))", "(red:1.21)"),
    # ComfyUI has no square brackets, and does not limit a weight.
    ("[red]", "(red:0.9)"),
    ("(red:9)", "(red:2)"),
    ("(a (b:1.2) c)", "(a :1.1)(b:1.32)( c:1.1)"),
    ("cat \\(film\\)", "cat \\(film\\)"),
    ("(red door", "\\(red door"),
])
def test_comfy_prompt_says_the_same_in_comfyui_syntax(raw, expected):
    assert comfy_prompt(raw) == expected


def test_comfy_workflow_carries_the_weights():
    workflow, _ = build_image_workflow(
        model="sdxl", prompt="a [red] door", negative_prompt="((blur))", width=512, height=512,
        steps=4, cfg_scale=7.0, scheduler="Euler a", seed=1)
    assert workflow["2"]["inputs"]["text"] == "a (red:0.9) door"
    assert workflow["3"]["inputs"]["text"] == "(blur:1.21)"
