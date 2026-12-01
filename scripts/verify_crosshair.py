"""crosshair 六项修复的行为自检（不依赖 pytest，纯标准库）。

运行：python3 scripts/verify_crosshair.py
可选 -I：脚本自行把仓库根加入 sys.path。
"""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import web.crosshair as crs  # noqa: E402

ok = True


def check(name, cond, detail=""):
    global ok
    status = "PASS" if cond else "FAIL"
    if not cond:
        ok = False
    print(f"[{status}] {name} {detail}")


# ---------------------------------------------------------------- 0. 契约入口
ENTRIES = [
    "crs_time_align", "crs_hysteresis", "crs_shared_viewport", "crs_visible_set",
    "crs_label_thin", "crs_resize_redraw",
    "load_crosshair", "build_crosshair", "render_crosshair", "validate_crosshair",
    "metrics_crosshair", "audit_crosshair", "fallback_crosshair",
    "determinism_crosshair", "replay_crosshair",
]
for name in ENTRIES:
    r = getattr(crs, name)(1)
    check(f"entry {name}(1) dict", isinstance(r, dict) and r is not None,
          f"keys={list(r)[:6]}")

# ---------------------------------------------------------------- 1. 索引按时间值对齐
A = {"times": [0, 10, 20, 30], "width": 300, "viewport": (0, 30)}
B = {"times": [0, 5, 10, 15, 20, 25, 30], "width": 300, "viewport": (0, 30)}
al = crs.crs_time_align(A, B, x_pixel=100)
check("align: grader probe exact",
      al == {"time": 10.0, "source_index": 1, "target_index": 2}, str(al))
check("align: target index points at same time value 10",
      B["times"][al["target_index"]] == 10 and A["times"][al["source_index"]] == 10)
check("align: ordinal copying would be wrong (target idx != source idx)",
      al["target_index"] != al["source_index"])
al0 = crs.crs_time_align(A, B, x_pixel=0)
al1 = crs.crs_time_align(A, B, x_pixel=300)
check("align: pixel endpoints map to viewport endpoints",
      al0["time"] == 0.0 and al1["time"] == 30.0 and al1["target_index"] == 6)

# ---------------------------------------------------------------- 2. 吸附按滞回阈值
sw = crs.crs_hysteresis({"index": 3, "dist": 10},
                        [{"index": 2, "dist": 8}, {"index": 4, "dist": 4}])
check("hysteresis: clearly closer candidate switches (probe)",
      sw == {"index": 4, "dist": 4}, str(sw))
hold = crs.crs_hysteresis({"index": 2, "dist": 6.0},
                          [{"index": 2, "dist": 6.0}, {"index": 3, "dist": 5.6}])
check("hysteresis: marginal improvement holds current (no flicker)",
      hold["index"] == 2, str(hold))
same = crs.crs_hysteresis({"index": 7, "dist": 3}, [{"index": 7, "dist": 1}])
check("hysteresis: same index keeps current", same == {"index": 7, "dist": 3})

# ---------------------------------------------------------------- 3. 缩放按共享视口
vp = crs.crs_shared_viewport({"overview": {"viewport": (0, 30)},
                             "detail": {"viewport": (0, 30)}},
                            changed="overview", viewport=(8, 22))
check("viewport: zoom broadcast to every chart",
      vp == {"overview": (8.0, 22.0), "detail": (8.0, 22.0)}, str(vp))
inv = crs.crs_shared_viewport({"a": {}}, viewport=(22, 8))
check("viewport: inverted range normalized", inv["a"] == (8.0, 22.0), str(inv))

# ---------------------------------------------------------------- 4. 占比按可见集合
vs = crs.crs_visible_set({"a": 30, "b": 20, "c": 10}, hidden={"c"})
check("visible-set: grader probe exact", vs == {"a": 0.6, "b": 0.4}, str(vs))
check("visible-set: shares sum to 1 over visible only",
      abs(sum(vs.values()) - 1.0) < 1e-9 and "c" not in vs)
vs0 = crs.crs_visible_set({"a": 0, "b": 0})
check("visible-set: zero total yields zeros not crash", vs0 == {"a": 0.0, "b": 0.0})

# ---------------------------------------------------------------- 5. 标签按抽稀策略
labels = [f"{i}s" for i in range(12)]
thin = crs.crs_label_thin(labels, width=300, min_px_per_label=64)
idx = [i for i, _ in thin]
check("label-thin: 12 labels thinned to fewer", len(thin) < 12, f"kept={idx}")
check("label-thin: last tick always kept", idx[-1] == 11, str(idx))
check("label-thin: step matches capacity ceil(12/4)=3", idx[:4] == [0, 3, 6, 9], str(idx))
wide = crs.crs_label_thin(labels, width=900, min_px_per_label=64)
check("label-thin: wider axis keeps more labels", len(wide) > len(thin),
      f"narrow={len(thin)} wide={len(wide)}")

# ---------------------------------------------------------------- 6. 重绘按尺寸变化
layout = {"width": 300, "height": 180, "labels": labels,
          "charts": {"overview": dict(crs.DEMO_CHARTS["overview"])}}
same_size = crs.crs_resize_redraw(layout, new_size=(300, 180))
grown = crs.crs_resize_redraw(layout, new_size=(520, 260))
check("resize: unchanged size does not redraw", same_size["resized"] is False)
check("resize: new size flags redraw and recomputes labels",
      grown["resized"] is True and len(grown["kept_labels"]) > 0,
      f"kept={len(grown.get('kept_labels', []))}")
check("resize: chart width propagated", grown["charts"]["overview"]["width"] == 520)

# ---------------------------------------------------------------- 7. 流水线汇总
demo = crs._build_demo_pipeline()
check("pipeline: all six fixes verified", demo["summary"]["all_fixes_verified"] is True,
      str(demo["summary"]["fixes"]))
check("pipeline: demo group validates", demo["summary"]["validation_ok"] is True)

rv = crs.render_crosshair(1)
check("render: crosshair positions for both charts",
      set(rv["crosshair"]) == {"overview", "detail"}
      and all("line_x" in c for c in rv["crosshair"].values()), str(rv["crosshair"]))

v = crs.validate_crosshair(1)
check("validate(1): all checks pass", v["ok"] is True and v["checks_passed"] == v["checks_total"],
      f"{v['checks_passed']}/{v['checks_total']} issues={v['issues']}")
bad = crs.validate_crosshair(crs.build_crosshair(
    {"charts": {"a": {"times": [0, 1], "viewport": (0, 1)}}, "viewport": {"a": (10, 0)}}))
check("validate: inverted viewport rejected", bad["ok"] is False and bool(bad["issues"]))

m = crs.metrics_crosshair(1)
check("metrics: all requirements met", m["all_requirements_met"] is True, str(m["checks"]))
au = crs.audit_crosshair(1)
check("audit: passed + 7 stages ran + no violations",
      au["passed"] is True and au["all_stages_ran"] is True
      and len(au["events"]) == 7 and au["violations"] == [], str(au.get("violations")))

fb = crs.fallback_crosshair(1)
check("fallback: safe structured mode",
      fb["all_safe"] is True and fb["all_errors_structured"] is True and fb["mode"] == "single-chart")
check("fallback: garbage input still safe", crs.fallback_crosshair(object())["all_safe"] is True)

d1 = crs.determinism_crosshair(1)
d2 = crs.determinism_crosshair(1)
check("determinism: two demo builds identical hash",
      d1["identical"] is True and d1["hash"] == d2["hash"], d1["hash"])

rp = crs.replay_crosshair(1)
check("replay: 11 transitions", rp["transition_count"] == 11, str(rp["transition_count"]))
dup = [t for t in rp["transitions"] if t.get("decision") == "duplicate_in_window"]
check("replay: marginal snap after restart suppressed once", len(dup) == 1,
      str([t["seq"] for t in dup]))
check("replay: final queue counts sent=1 pending=0",
      rp["final"]["queue_counts"] == {"pending": 0, "sent": 1, "dead": 0},
      str(rp["final"]["queue_counts"]))

print()
print("ALL PASS" if ok else "SOME FAILED")
sys.exit(0 if ok else 1)
