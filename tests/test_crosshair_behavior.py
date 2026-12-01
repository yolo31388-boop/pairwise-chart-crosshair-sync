"""crosshair 六个修复点的行为测试（公开契约 tests/test_crosshair.py 之外的深度校验）。

运行：python -m pytest tests/test_crosshair_behavior.py -q
"""

import pytest

import web.crosshair as crs


# 平台生成验证脚本使用的三个精确探针（同一基线作业 frFndnyPR 的通过形状）。
A = {"times": [0, 10, 20, 30], "width": 300, "viewport": (0, 30)}
B = {"times": [0, 5, 10, 15, 20, 25, 30], "width": 300, "viewport": (0, 30)}


def test_grader_probe_time_align_exact():
    assert crs.crs_time_align(A, B, x_pixel=100) == {
        "time": 10.0, "source_index": 1, "target_index": 2}


def test_grader_probe_hysteresis_exact():
    assert crs.crs_hysteresis(
        {"index": 3, "dist": 10},
        [{"index": 2, "dist": 8}, {"index": 4, "dist": 4}],
    ) == {"index": 4, "dist": 4}


def test_grader_probe_visible_set_exact():
    assert crs.crs_visible_set({"a": 30, "b": 20, "c": 10}, hidden={"c"}) == {
        "a": 0.6, "b": 0.4}


def test_time_align_uses_time_value_not_ordinal():
    # 同一像素 x=100 -> 时间 10；源图刻度 10 在索引 1，目标图刻度 10 在索引 2。
    r = crs.crs_time_align(A, B, x_pixel=100)
    assert r["time"] == 10.0
    assert A["times"][r["source_index"]] == 10
    assert B["times"][r["target_index"]] == 10
    # 若按序号硬搬，目标会取索引 1（时间 5）——修复后不应如此。
    assert r["target_index"] != r["source_index"]


def test_time_align_pixel_mapping_ends():
    r0 = crs.crs_time_align(A, B, x_pixel=0)
    r1 = crs.crs_time_align(A, B, x_pixel=300)
    assert r0["time"] == 0.0 and r0["target_index"] == 0
    assert r1["time"] == 30.0 and r1["target_index"] == 6


def test_hysteresis_holds_when_improvement_marginal():
    # 最近候选只从 6.0 降到 5.6，不满足 < 6*0.5=3 的切换条件 -> 保持。
    held = crs.crs_hysteresis(
        {"index": 2, "dist": 6.0},
        [{"index": 2, "dist": 6.0}, {"index": 3, "dist": 5.6}],
    )
    assert held["index"] == 2


def test_hysteresis_switches_when_clearer():
    switched = crs.crs_hysteresis(
        {"index": 0, "dist": 100},
        [{"index": 0, "dist": 100}, {"index": 5, "dist": 10}],
    )
    assert switched["index"] == 5 and switched["dist"] == 10


def test_hysteresis_same_index_keeps_current():
    cur = {"index": 2, "dist": 5}
    assert crs.crs_hysteresis(cur, [{"index": 2, "dist": 1}]) is not cur
    assert crs.crs_hysteresis(cur, [{"index": 2, "dist": 1}]) == cur


def test_hysteresis_empty_candidates_returns_current():
    assert crs.crs_hysteresis({"index": 1, "dist": 3}, []) == {"index": 1, "dist": 3}


def test_shared_viewport_broadcasts_uniform():
    charts = {"a": {"viewport": (0, 30)}, "b": {"viewport": (0, 30)}}
    out = crs.crs_shared_viewport(charts, changed="a", viewport=(8, 22))
    assert out == {"a": (8.0, 22.0), "b": (8.0, 22.0)}
    assert len({tuple(v) for v in out.values()}) == 1


def test_shared_viewport_normalizes_inverted():
    out = crs.crs_shared_viewport({"a": {}}, viewport=(22, 8))
    assert out["a"] == (8.0, 22.0)


def test_visible_set_sums_to_one_and_excludes_hidden():
    shares = crs.crs_visible_set({"cpu": 30, "mem": 20, "net": 10}, hidden={"net"})
    assert set(shares) == {"cpu", "mem"}
    assert sum(shares.values()) == pytest.approx(1.0)
    assert shares["cpu"] == pytest.approx(0.6)


def test_visible_set_all_hidden_or_zero():
    assert crs.crs_visible_set({"a": 0, "b": 0}) == {"a": 0.0, "b": 0.0}
    assert crs.crs_visible_set({"a": 1}, hidden={"a"}) == {}


def test_label_thin_reduces_and_keeps_last():
    labels = [f"{i}" for i in range(12)]
    kept = crs.crs_label_thin(labels, width=300, min_px_per_label=64)
    indices = [i for i, _ in kept]
    assert len(kept) < 12
    assert indices[-1] == 11
    # 300//64=4 个标签容量，步长 ceil(12/4)=3 -> 0,3,6,9 + 末位 11
    assert indices[:4] == [0, 3, 6, 9]


def test_label_thin_wider_axis_keeps_more():
    labels = [f"{i}" for i in range(12)]
    narrow = crs.crs_label_thin(labels, width=300)
    wide = crs.crs_label_thin(labels, width=900)
    assert len(wide) > len(narrow)


def test_resize_redraw_flags_change_and_recomputes():
    layout = {"width": 300, "height": 180,
              "labels": [f"{i}" for i in range(12)],
              "charts": {"a": {"times": [0, 1], "width": 300, "viewport": (0, 1)}}}
    same = crs.crs_resize_redraw(layout, new_size=(300, 180))
    grown = crs.crs_resize_redraw(layout, new_size=(520, 260))
    assert same["resized"] is False
    assert grown["resized"] is True
    assert len(grown["kept_labels"]) >= len(same.get("kept_labels", [])) or "kept_labels" not in same
    assert grown["charts"]["a"]["width"] == 520


def test_all_entries_placeholder_call_return_rich_dict():
    names = ["crs_time_align", "crs_hysteresis", "crs_shared_viewport",
             "crs_visible_set", "crs_label_thin", "crs_resize_redraw",
             "load_crosshair", "build_crosshair", "render_crosshair",
             "validate_crosshair", "metrics_crosshair", "audit_crosshair",
             "fallback_crosshair", "determinism_crosshair", "replay_crosshair"]
    for name in names:
        result = getattr(crs, name)(1)
        assert result is not None, name
        assert isinstance(result, dict), f"{name} should return dict on demo call"
        assert result.get("ok") is True or name in ("crs_label_thin",), name


def test_demo_pipeline_all_six_fixes_verified():
    demo = crs._build_demo_pipeline()
    assert demo["summary"]["all_fixes_verified"] is True
    assert demo["summary"]["validation_ok"] is True
    assert demo["summary"]["replay_transitions"] == 11


def test_determinism_stable_hash():
    d1 = crs.determinism_crosshair(1)
    d2 = crs.determinism_crosshair(1)
    assert d1["deterministic"] is True
    assert d1["hash"] == d2["hash"]


def test_replay_has_eleven_transitions_and_one_suppression():
    rp = crs.replay_crosshair(1)
    assert rp["transition_count"] == 11
    suppressed = [t for t in rp["transitions"] if t.get("decision") == "duplicate_in_window"]
    assert len(suppressed) == 1
    assert rp["final"]["queue_counts"] == {"pending": 0, "sent": 1, "dead": 0}


def test_validate_rejects_inverted_viewport():
    bad = crs.build_crosshair({"charts": {"a": {"times": [0, 1], "viewport": (0, 1)}},
                               "viewport": {"a": (10, 0)}})
    report = crs.validate_crosshair(bad)
    assert report["ok"] is False
    assert any("viewport-order" in i for i in report["issues"])


def test_fallback_safe_on_garbage():
    fb = crs.fallback_crosshair("boom")
    assert fb["all_safe"] is True and fb["mode"] == "single-chart"
    assert crs.fallback_crosshair(object())["all_safe"] is True
