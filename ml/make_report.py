"""Строит SVG-графики для отчёта по ml/metrics_experiments.json."""
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ML_DIR = ROOT / "ml"
DATA_PATH = ML_DIR / "metrics_experiments.json"
OUT_DIR = ML_DIR / "report_plots"

BLUE = "#2f6fb0"
ORANGE = "#d97706"
GREEN = "#2e7d32"
RED = "#c0392b"
GRID = "#e5e7eb"
TEXT = "#1f2937"
MUTED = "#6b7280"


def esc(value):
    return html.escape(str(value), quote=True)


def svg_document(width, height, body):
    return (
        f'<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" '
        f'height="{height}" viewBox="0 0 {width} {height}">\n'
        f'<rect width="100%" height="100%" fill="#ffffff"/>\n{body}\n</svg>\n'
    )


def text(x, y, value, size=12, anchor="start", fill=TEXT, weight="normal",
         rotate=None):
    transform = f' transform="rotate({rotate} {x} {y})"' if rotate else ""
    return (
        f'<text x="{x:.1f}" y="{y:.1f}" font-family="Segoe UI, Arial, sans-serif" '
        f'font-size="{size}" text-anchor="{anchor}" fill="{fill}" '
        f'font-weight="{weight}"{transform}>{esc(value)}</text>'
    )


def nice_max(value, step=0.1):
    return max(step, step * int(value / step + (1 if value % step else 0)))


def bar_chart(filename, title, labels, series, ymax=None, width=920,
              height=380, subtitle=None):
    count = len(labels)
    series_count = len(series)
    values = [value for _name, data, _color in series for value in data]
    top = ymax or nice_max(max(values) * 1.12, 0.1)
    left, right, top_margin, bottom = 64, 24, 62, 96
    plot_w = width - left - right
    plot_h = height - top_margin - bottom
    group_w = plot_w / count
    bar_w = min(46.0, group_w * 0.72 / max(1, series_count))
    body = [text(left, 28, title, size=17, weight="bold")]
    if subtitle:
        body.append(text(left, 46, subtitle, size=11, fill=MUTED))
    for tick in range(int(round(top / 0.1)) + 1):
        value = tick * 0.1
        y = top_margin + plot_h * (1 - value / top)
        body.append(
            f'<line x1="{left}" y1="{y:.1f}" x2="{left + plot_w}" y2="{y:.1f}" '
            f'stroke="{GRID}" stroke-width="1"/>'
        )
        body.append(text(left - 8, y + 4, f"{value:.2f}", size=10, anchor="end",
                         fill=MUTED))
    body.append(
        f'<line x1="{left}" y1="{top_margin + plot_h}" '
        f'x2="{left + plot_w}" y2="{top_margin + plot_h}" stroke="{TEXT}" '
        f'stroke-width="1.2"/>'
    )
    for index, label in enumerate(labels):
        center = left + group_w * (index + 0.5)
        for series_index, (name, data, color) in enumerate(series):
            value = data[index]
            bar_h = plot_h * value / top if top else 0
            x = center - bar_w * series_count / 2 + bar_w * series_index
            y = top_margin + plot_h - bar_h
            body.append(
                f'<rect x="{x:.1f}" y="{y:.1f}" width="{bar_w - 1.5:.1f}" '
                f'height="{bar_h:.1f}" fill="{color}" rx="2"/>'
            )
            body.append(text(x + (bar_w - 1.5) / 2, y - 5, f"{value:.3f}",
                             size=9, anchor="middle", fill=TEXT))
        lines = label.split("\n")
        for line_index, line in enumerate(lines):
            body.append(text(center, top_margin + plot_h + 18 + line_index * 13,
                             line, size=10, anchor="middle", fill=TEXT))
    legend_x = left
    legend_y = height - 20
    for index, (name, _data, color) in enumerate(series):
        x = legend_x + index * 130
        body.append(
            f'<rect x="{x}" y="{legend_y - 10}" width="14" height="10" '
            f'fill="{color}" rx="2"/>'
        )
        body.append(text(x + 20, legend_y, name, size=11))
    (OUT_DIR / filename).write_text(
        svg_document(width, height, "\n".join(body)), encoding="utf-8"
    )


def epochs_chart(filename, rows):
    epochs = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120]
    hr = [rows[f"epochs:{epoch}:valid"]["metrics"]["model"]["all"]["hit_rate"]
          for epoch in epochs]
    ndcg = [rows[f"epochs:{epoch}:valid"]["metrics"]["model"]["all"]["ndcg"]
            for epoch in epochs]
    loss = [rows[f"epochs:{epoch}:valid"]["loss_final"] for epoch in epochs]
    width, height = 980, 380
    left, top_margin, bottom = 64, 64, 86
    left_w, gap = 540, 70
    right_w = width - left - left_w - gap - 24
    plot_h = height - top_margin - bottom
    body = [text(left, 28, "Кривая обучения: validation-ансамбль из 5 сидов",
                 size=17, weight="bold")]
    body.append(text(left, 47, "category-only two-tower, dropout=0, 40 эпох — выбранная точка",
                     size=11, fill=MUTED))

    def x_pos(index, plot_left, plot_w):
        return plot_left + plot_w * index / (len(epochs) - 1)

    def y_pos(value, plot_top, plot_max, minimum=0.0):
        return plot_top + plot_h * (1 - (value - minimum) / (plot_max - minimum))

    for tick in range(0, 7):
        value = 0.10 * tick
        y = y_pos(value, top_margin, 0.60)
        body.append(f'<line x1="{left}" y1="{y:.1f}" x2="{left + left_w}" '
                    f'y2="{y:.1f}" stroke="{GRID}"/>')
        body.append(text(left - 8, y + 4, f"{value:.2f}", size=10, anchor="end",
                         fill=MUTED))
    body.append(f'<line x1="{left}" y1="{top_margin + plot_h}" '
                f'x2="{left + left_w}" y2="{top_margin + plot_h}" stroke="{TEXT}"/>')
    for series_index, (name, data, color) in enumerate((
        ("HR@8", hr, BLUE), ("NDCG@8", ndcg, ORANGE),
    )):
        points = " ".join(
            f"{x_pos(i, left, left_w):.1f},{y_pos(value, top_margin, 0.60):.1f}"
            for i, value in enumerate(data)
        )
        body.append(f'<polyline points="{points}" fill="none" stroke="{color}" '
                    f'stroke-width="2.4"/>')
        for i, value in enumerate(data):
            x = x_pos(i, left, left_w)
            y = y_pos(value, top_margin, 0.60)
            body.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3" fill="{color}"/>')
        body.append(text(left + series_index * 90, height - 22, name, size=11,
                         fill=color, weight="bold"))
    chosen_index = epochs.index(40)
    chosen_x = x_pos(chosen_index, left, left_w)
    body.append(f'<line x1="{chosen_x:.1f}" y1="{top_margin}" '
                f'x2="{chosen_x:.1f}" y2="{top_margin + plot_h}" stroke="{GREEN}" '
                f'stroke-dasharray="5,4" stroke-width="1.4"/>')
    body.append(text(chosen_x + 5, top_margin + 14, "выбрано: 40", size=10,
                     fill=GREEN, weight="bold"))

    right = left + left_w + gap
    loss_min, loss_max = 0.40, 0.65
    for tick in range(0, 6):
        value = loss_min + (loss_max - loss_min) * tick / 5
        y = y_pos(value, top_margin, loss_max, loss_min)
        body.append(f'<line x1="{right}" y1="{y:.1f}" x2="{right + right_w}" '
                    f'y2="{y:.1f}" stroke="{GRID}"/>')
        body.append(text(right - 8, y + 4, f"{value:.2f}", size=10, anchor="end",
                         fill=MUTED))
    body.append(f'<line x1="{right}" y1="{top_margin + plot_h}" '
                f'x2="{right + right_w}" y2="{top_margin + plot_h}" stroke="{TEXT}"/>')
    points = " ".join(
        f"{x_pos(i, right, right_w):.1f},{y_pos(value, top_margin, loss_max, loss_min):.1f}"
        for i, value in enumerate(loss)
    )
    body.append(f'<polyline points="{points}" fill="none" stroke="{GREEN}" '
                f'stroke-width="2.4"/>')
    for i, value in enumerate(loss):
        x = x_pos(i, right, right_w)
        y = y_pos(value, top_margin, loss_max, loss_min)
        body.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3" fill="{GREEN}"/>')
    body.append(text(right, height - 22, "train loss (среднее 5 сидов)",
                     size=11, fill=GREEN, weight="bold"))
    for i, epoch in enumerate(epochs):
        x = x_pos(i, left, left_w)
        body.append(text(x, top_margin + plot_h + 16, str(epoch), size=9,
                         anchor="end", fill=MUTED, rotate=-45))
    body.append(text(left + left_w / 2, height - 10, "эпоха", size=11,
                     anchor="middle", fill=MUTED))
    (OUT_DIR / filename).write_text(
        svg_document(width, height, "\n".join(body)), encoding="utf-8"
    )


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    document = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    rows = {row["result_id"]: row for row in document["results"]}

    architectures = [
        ("architecture:category:valid", "category"),
        ("architecture:bilinear-category:valid", "bilinear\ncategory"),
        ("architecture:content+category:valid", "content+\ncategory"),
        ("architecture:id+content+category:valid", "id+content+\ncategory"),
        ("architecture:id+category:valid", "id+\ncategory"),
        ("architecture:id:valid", "id"),
        ("architecture:id+content:valid", "id+\ncontent"),
        ("architecture:content:valid", "content"),
    ]
    bar_chart(
        "architecture.svg",
        "Сравнение архитектур и признаков (validation, 3 сида)",
        [label for _key, label in architectures],
        [
            ("HR@8", [rows[key]["metrics"]["model"]["all"]["hit_rate"]
                      for key, _ in architectures], BLUE),
            ("NDCG@8", [rows[key]["metrics"]["model"]["all"]["ndcg"]
                        for key, _ in architectures], ORANGE),
        ],
        ymax=0.6,
        subtitle="Все модели обучались на train-парах с train-only негативами; 40 эпох",
    )

    final_valid = rows["final:category-ensemble:valid"]
    final_test = rows["final:category-ensemble:test"]
    cosine_test = rows["baseline:category_cosine:test"]
    popularity_test = rows["baseline:popularity:test"]
    random_test = rows["baseline:random:test"]
    final_labels = [
        "Модель\nvalidation", "Модель\ntest", "Модель\ntest synth",
        "Косинус\nкатегорий test", "Popularity\ntest", "Random\ntest",
    ]
    final_series = [
        ("HR@8", [
            final_valid["metrics"]["model"]["all"]["hit_rate"],
            final_test["metrics"]["model"]["all"]["hit_rate"],
            final_test["metrics"]["model"]["synth"]["hit_rate"],
            cosine_test["metrics"]["model"]["all"]["hit_rate"],
            popularity_test["metrics"]["popularity"]["all"]["hit_rate"],
            random_test["metrics"]["random"]["all"]["hit_rate"],
        ], BLUE),
        ("NDCG@8", [
            final_valid["metrics"]["model"]["all"]["ndcg"],
            final_test["metrics"]["model"]["all"]["ndcg"],
            final_test["metrics"]["model"]["synth"]["ndcg"],
            cosine_test["metrics"]["model"]["all"]["ndcg"],
            popularity_test["metrics"]["popularity"]["all"]["ndcg"],
            random_test["metrics"]["random"]["all"]["ndcg"],
        ], ORANGE),
    ]
    bar_chart(
        "final_metrics.svg", "Итоговая модель и бейзлайны",
        final_labels, final_series, ymax=0.6,
        subtitle="validation и test; synth — 1000 синтетических пользователей",
    )

    ensemble_keys = [
        "ensemble_size:1:epochs=40:valid", "ensemble_size:2:epochs=40:valid",
        "ensemble_size:3:epochs=40:valid", "ensemble_size:5:epochs=40:valid",
    ]
    bar_chart(
        "ensemble_size.svg", "Размер ансамбля (validation, 40 эпох)",
        ["1 сид", "2 сида", "3 сида", "5 сидов"],
        [
            ("HR@8", [rows[key]["metrics"]["model"]["all"]["hit_rate"]
                      for key in ensemble_keys], BLUE),
            ("NDCG@8", [rows[key]["metrics"]["model"]["all"]["ndcg"]
                        for key in ensemble_keys], ORANGE),
        ],
        ymax=0.6,
    )

    epochs_chart("epochs.svg", rows)
    print("Saved plots to", OUT_DIR)


if __name__ == "__main__":
    main()
