//! Draws one frame of a timeline at time t: 854 × 480, dark background, eased motion.

use std::collections::HashMap;

use crate::scene::{Change, Obj, Rgb, Shape, Timeline};
use tiny_skia::{Color, FillRule, LineCap, LineJoin, Paint, PathBuilder, Pixmap, Stroke, Transform};

pub const WIDTH: u32 = 854;
pub const HEIGHT: u32 = 480;
pub const BACKGROUND: [u8; 3] = [0x11, 0x13, 0x18];
const UNIT: f64 = WIDTH as f64 / 16.0; // pixels per canvas unit
const STROKE: f32 = 4.0;

/// 0..1 with gentle start and finish.
fn ease(p: f64) -> f64 {
    let p = p.clamp(0.0, 1.0);
    p * p * (3.0 - 2.0 * p)
}

fn progress(t: f64, at: f64, dur: f64) -> f64 {
    if t < at { 0.0 } else if dur <= 0.0 { 1.0 } else { ease((t - at) / dur) }
}

fn lerp(a: f64, b: f64, p: f64) -> f64 {
    a + (b - a) * p
}

fn to_px(x: f64, y: f64) -> (f32, f32) {
    ((WIDTH as f64 / 2.0 + x * UNIT) as f32, (HEIGHT as f64 / 2.0 - y * UNIT) as f32)
}

/// Where an object is and how it looks at time t.
#[derive(Clone, Copy)]
struct Look {
    x: f64,
    y: f64,
    color: Rgb,
    alpha: f64,
    grow: f64,
    scale: f64,
}

fn look(o: &Obj, t: f64) -> Option<Look> {
    if t < o.born {
        return None;
    }
    let mut l = Look { x: o.x, y: o.y, color: o.color, alpha: 1.0, grow: progress(t, o.born, o.grow), scale: 1.0 };
    for e in o.events.iter().filter(|e| t >= e.at) {
        let p = progress(t, e.at, e.dur);
        match e.change {
            Change::Move { x, y } => (l.x, l.y) = (lerp(l.x, x, p), lerp(l.y, y, p)),
            Change::Recolor(c) => {
                for i in 0..3 {
                    l.color[i] = lerp(l.color[i] as f64, c[i] as f64, p).round() as u8;
                }
            }
            Change::FadeOut => l.alpha *= 1.0 - p,
            Change::Highlight => {
                let raw = if e.dur <= 0.0 { 1.0 } else { ((t - e.at) / e.dur).clamp(0.0, 1.0) };
                l.scale *= 1.0 + 0.18 * (std::f64::consts::PI * raw).sin();
            }
        }
    }
    (l.alpha > 0.002).then_some(l)
}

fn paint(c: Rgb, alpha: f64) -> Paint<'static> {
    let mut p = Paint::default();
    p.set_color(Color::from_rgba8(c[0], c[1], c[2], (alpha.clamp(0.0, 1.0) * 255.0).round() as u8));
    p.anti_alias = true;
    p
}

/// The first `frac` of a polyline (by length), as points.
fn prefix(points: &[(f64, f64)], frac: f64) -> Vec<(f64, f64)> {
    if frac >= 1.0 || points.len() < 2 {
        return points.to_vec();
    }
    let lens: Vec<f64> = points.windows(2).map(|w| (w[1].0 - w[0].0).hypot(w[1].1 - w[0].1)).collect();
    let mut left = lens.iter().sum::<f64>() * frac.max(0.0);
    let mut out = vec![points[0]];
    for (i, len) in lens.iter().enumerate() {
        if left >= *len {
            out.push(points[i + 1]);
            left -= len;
        } else {
            let p = if *len > 0.0 { left / len } else { 0.0 };
            out.push((lerp(points[i].0, points[i + 1].0, p), lerp(points[i].1, points[i + 1].1, p)));
            break;
        }
    }
    out
}

pub struct Renderer {
    font: fontdue::Font,
    glyphs: HashMap<(char, u32), (fontdue::Metrics, Vec<u8>)>,
}

impl Renderer {
    pub fn new(font: &[u8]) -> Result<Self, String> {
        let font = fontdue::Font::from_bytes(font, fontdue::FontSettings::default()).map_err(|e| e.to_string())?;
        Ok(Self { font, glyphs: HashMap::new() })
    }

    fn polyline(&self, pix: &mut Pixmap, pts: &[(f64, f64)], c: Rgb, alpha: f64, width: f32) {
        let mut pb = PathBuilder::new();
        let mut started = false;
        for &(x, y) in pts {
            let (px, py) = to_px(x, y);
            if started { pb.line_to(px, py) } else { pb.move_to(px, py) }
            started = true;
        }
        if let Some(path) = pb.finish() {
            let stroke = Stroke { width, line_cap: LineCap::Round, line_join: LineJoin::Round, ..Stroke::default() };
            pix.stroke_path(&path, &paint(c, alpha), &stroke, Transform::identity(), None);
        }
    }

    fn fill(&self, pix: &mut Pixmap, pts: &[(f64, f64)], c: Rgb, alpha: f64) {
        let mut pb = PathBuilder::new();
        for (i, &(x, y)) in pts.iter().enumerate() {
            let (px, py) = to_px(x, y);
            if i == 0 { pb.move_to(px, py) } else { pb.line_to(px, py) }
        }
        pb.close();
        if let Some(path) = pb.finish() {
            pix.fill_path(&path, &paint(c, alpha), FillRule::Winding, Transform::identity(), None);
        }
    }

    fn text(&mut self, pix: &mut Pixmap, text: &str, x: f64, y: f64, size: f64, c: Rgb, alpha: f64) {
        // Sizes snap to 2 px so a highlight pulse reuses a few cached glyph sizes.
        let px_size = (((size * UNIT) / 2.0).round() * 2.0).max(4.0) as u32;
        for ch in text.chars() {
            let font = &self.font;
            self.glyphs.entry((ch, px_size)).or_insert_with(|| font.rasterize(ch, px_size as f32));
        }
        let width: f32 = text.chars().map(|ch| self.glyphs[&(ch, px_size)].0.advance_width).sum();
        let lm = self.font.horizontal_line_metrics(px_size as f32);
        let (cx, cy) = to_px(x, y);
        let (ascent, descent) = lm.map(|m| (m.ascent, m.descent)).unwrap_or((px_size as f32 * 0.8, -(px_size as f32) * 0.2));
        let baseline = cy + (ascent + descent) / 2.0; // vertically centred on y
        let (w, h) = (pix.width() as i32, pix.height() as i32);
        let opacity = (alpha.clamp(0.0, 1.0) * 255.0).round() as u32;
        if opacity == 0 {
            return;
        }
        let data = pix.data_mut();
        let mut pen = cx - width / 2.0;
        for ch in text.chars() {
            let (m, bitmap) = &self.glyphs[&(ch, px_size)];
            let gx = pen.round() as i32 + m.xmin;
            let gy = baseline.round() as i32 - m.height as i32 - m.ymin;
            pen += m.advance_width;
            for row in 0..m.height as i32 {
                let py = gy + row;
                if py < 0 || py >= h {
                    continue;
                }
                for col in 0..m.width as i32 {
                    let px = gx + col;
                    if px < 0 || px >= w {
                        continue;
                    }
                    let cov = bitmap[(row * m.width as i32 + col) as usize] as u32 * opacity / 255;
                    if cov == 0 {
                        continue;
                    }
                    let i = ((py * w + px) * 4) as usize; // premultiplied RGBA, opaque background
                    for k in 0..3 {
                        data[i + k] = ((c[k] as u32 * cov + data[i + k] as u32 * (255 - cov) + 127) / 255) as u8;
                    }
                    data[i + 3] = 255;
                }
            }
        }
    }

    pub fn frame(&mut self, tl: &Timeline, t: f64) -> Pixmap {
        let mut pix = Pixmap::new(WIDTH, HEIGHT).expect("frame size");
        pix.fill(Color::from_rgba8(BACKGROUND[0], BACKGROUND[1], BACKGROUND[2], 255));
        let looks: Vec<Option<Look>> = tl.objects.iter().map(|o| look(o, t)).collect();
        for (o, l) in tl.objects.iter().zip(&looks) {
            let Some(l) = *l else { continue };
            let (a, g, s) = (l.alpha, l.grow, l.scale);
            match &o.shape {
                Shape::Circle { r } => {
                    let r = r * s;
                    let ring: Vec<_> = (0..=96).map(|i| {
                        let th = std::f64::consts::FRAC_PI_2 + i as f64 / 96.0 * std::f64::consts::TAU;
                        (l.x + r * th.cos(), l.y + r * th.sin())
                    }).collect();
                    if o.fill {
                        self.fill(&mut pix, &ring, l.color, a * g);
                    }
                    self.polyline(&mut pix, &prefix(&ring, g), l.color, a, STROKE);
                }
                Shape::Rect { w, h } => {
                    let (hw, hh) = (w * s / 2.0, h * s / 2.0);
                    let pts = [(l.x - hw, l.y + hh), (l.x + hw, l.y + hh), (l.x + hw, l.y - hh), (l.x - hw, l.y - hh), (l.x - hw, l.y + hh)];
                    if o.fill {
                        self.fill(&mut pix, &pts, l.color, a * g);
                    }
                    self.polyline(&mut pix, &prefix(&pts, g), l.color, a, STROKE);
                }
                Shape::Dot => {
                    let r = 0.12 * s * g.max(0.01);
                    let ring: Vec<_> = (0..32).map(|i| {
                        let th = i as f64 / 32.0 * std::f64::consts::TAU;
                        (l.x + r * th.cos(), l.y + r * th.sin())
                    }).collect();
                    self.fill(&mut pix, &ring, l.color, a);
                }
                Shape::Line { dx, dy, arrow } => {
                    let (ex, ey) = (l.x + dx * g, l.y + dy * g);
                    self.polyline(&mut pix, &[(l.x, l.y), (ex, ey)], l.color, a, STROKE * s as f32);
                    let len = dx.hypot(*dy);
                    if *arrow && len > 0.0 && g > 0.05 {
                        let (ux, uy) = (dx / len, dy / len);
                        let head = 0.3f64.min(len * 0.4) * s;
                        let tip = [(ex, ey), (ex - ux * head - uy * head * 0.55, ey - uy * head + ux * head * 0.55), (ex - ux * head + uy * head * 0.55, ey - uy * head - ux * head * 0.55)];
                        self.fill(&mut pix, &tip, l.color, a);
                    }
                }
                Shape::Text { text, size } => self.text(&mut pix, text, l.x, l.y, size * s, l.color, a * g),
                Shape::Axes { w, h, xmin, xmax, ymin, ymax } => {
                    let (left, bottom) = (l.x - w / 2.0, l.y - h / 2.0);
                    // Axis lines sit at 0 when 0 is in range, else along the edge.
                    let ax_y = bottom + h * ((0.0f64).clamp(*ymin, *ymax) - ymin) / (ymax - ymin);
                    let ax_x = left + w * ((0.0f64).clamp(*xmin, *xmax) - xmin) / (xmax - xmin);
                    self.polyline(&mut pix, &prefix(&[(left, ax_y), (left + w, ax_y)], g), l.color, a, 2.5);
                    self.polyline(&mut pix, &prefix(&[(ax_x, bottom), (ax_x, bottom + h)], g), l.color, a, 2.5);
                    for (lo, hi, along_x) in [(*xmin, *xmax, true), (*ymin, *ymax, false)] {
                        let step = nice_step(hi - lo);
                        if !(step.is_finite() && step > 0.0) {
                            continue;
                        }
                        let first = (lo / step).ceil();
                        for k in 0..64 {
                            // Counted, not accumulated: a step below float spacing can never stall.
                            let v = (first + k as f64) * step;
                            if v > hi + 1e-9 {
                                break;
                            }
                            if v.abs() > step * 1e-6 {
                                let tick = if along_x {
                                    let px = left + w * (v - lo) / (hi - lo);
                                    [(px, ax_y - 0.08), (px, ax_y + 0.08)]
                                } else {
                                    let py = bottom + h * (v - lo) / (hi - lo);
                                    [(ax_x - 0.08, py), (ax_x + 0.08, py)]
                                };
                                self.polyline(&mut pix, &tick, l.color, a * g, 2.0);
                            }
                        }
                    }
                }
                Shape::Graph { axes, expr } => {
                    let (Shape::Axes { w, h, xmin, xmax, ymin, ymax }, Some(al)) = (&tl.objects[*axes].shape, looks[*axes]) else { continue };
                    let (left, bottom) = (al.x - w / 2.0, al.y - h / 2.0);
                    let n = 480;
                    let last = ((n as f64) * g).round() as usize;
                    let mut run: Vec<(f64, f64)> = Vec::new();
                    for i in 0..=last.min(n) {
                        let xv = xmin + (xmax - xmin) * i as f64 / n as f64;
                        let yv = expr.eval(xv);
                        if yv.is_finite() && yv >= *ymin && yv <= *ymax {
                            run.push((left + w * (xv - xmin) / (xmax - xmin), bottom + h * (yv - ymin) / (ymax - ymin)));
                        } else {
                            if run.len() > 1 {
                                self.polyline(&mut pix, &run, l.color, a, STROKE * s as f32);
                            }
                            run.clear();
                        }
                    }
                    if run.len() > 1 {
                        self.polyline(&mut pix, &run, l.color, a, STROKE * s as f32);
                    }
                }
            }
        }
        pix
    }
}

/// A round tick spacing giving roughly 4 to 10 ticks.
fn nice_step(span: f64) -> f64 {
    let raw = span / 8.0;
    let mag = 10f64.powf(raw.log10().floor());
    [1.0, 2.0, 5.0, 10.0].iter().map(|m| m * mag).find(|s| *s >= raw).unwrap_or(10.0 * mag)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene::{Scene, validate};

    pub const FONT: &str = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

    fn renderer() -> Renderer {
        Renderer::new(&std::fs::read(FONT).expect("DejaVu Sans installed")).unwrap()
    }

    fn timeline(v: serde_json::Value) -> Timeline {
        validate(&serde_json::from_value::<Scene>(v).unwrap()).unwrap()
    }

    /// Pixel at canvas units (x, y), as RGB.
    fn px(p: &Pixmap, x: f64, y: f64) -> [u8; 3] {
        let (cx, cy) = (WIDTH as f64 / 2.0 + x * WIDTH as f64 / 16.0, HEIGHT as f64 / 2.0 - y * WIDTH as f64 / 16.0);
        let c = p.pixel(cx as u32, cy as u32).unwrap();
        [c.red(), c.green(), c.blue()]
    }

    fn near(a: [u8; 3], b: [u8; 3]) -> bool {
        a.iter().zip(b).all(|(x, y)| (*x as i32 - y as i32).abs() <= 6)
    }

    const CYAN: [u8; 3] = [0x22, 0xd3, 0xee];

    #[test]
    fn empty_until_something_is_added() {
        let tl = timeline(serde_json::json!({ "steps": [{ "at": 1, "do": "add", "id": "c", "kind": "circle", "r": 1, "fill": true }] }));
        let p = renderer().frame(&tl, 0.5);
        assert!(p.pixels().iter().all(|c| near([c.red(), c.green(), c.blue()], BACKGROUND)));
    }

    #[test]
    fn filled_circle_appears_then_fades_out() {
        let tl = timeline(serde_json::json!({ "steps": [
            { "at": 0, "dur": 1, "do": "add", "id": "c", "kind": "circle", "r": 1, "fill": true },
            { "at": 3, "dur": 1, "do": "fade_out", "id": "c" }
        ]}));
        let mut r = renderer();
        assert!(near(px(&r.frame(&tl, 2.0), 0.0, 0.0), CYAN));
        assert!(near(px(&r.frame(&tl, 2.0), 3.0, 0.0), BACKGROUND));
        assert!(near(px(&r.frame(&tl, 4.5), 0.0, 0.0), BACKGROUND));
    }

    #[test]
    fn move_ends_at_the_new_place() {
        let tl = timeline(serde_json::json!({ "steps": [
            { "at": 0, "dur": 0, "do": "add", "id": "c", "kind": "circle", "r": 0.5, "fill": true },
            { "at": 1, "dur": 1, "do": "move", "id": "c", "x": 4, "y": 2 }
        ]}));
        let p = renderer().frame(&tl, 3.0);
        assert!(near(px(&p, 4.0, 2.0), CYAN));
        assert!(near(px(&p, 0.0, 0.0), BACKGROUND));
    }

    #[test]
    fn recolor_changes_the_colour() {
        let tl = timeline(serde_json::json!({ "steps": [
            { "at": 0, "dur": 0, "do": "add", "id": "c", "kind": "rect", "w": 2, "h": 2, "fill": true },
            { "at": 1, "dur": 0.5, "do": "recolor", "id": "c", "color": "rose" }
        ]}));
        assert!(near(px(&renderer().frame(&tl, 2.0), 0.0, 0.0), [0xfb, 0x71, 0x85]));
    }

    #[test]
    fn text_draws_in_its_place() {
        let tl = timeline(serde_json::json!({ "steps": [{ "at": 0, "dur": 0, "do": "add", "id": "t", "kind": "text", "text": "√π x² ███", "size": 1, "y": 2 }] }));
        let p = renderer().frame(&tl, 1.0);
        let lit = (0..WIDTH).filter(|&x| {
            let c = p.pixel(x, (HEIGHT as f64 / 2.0 - 2.0 * WIDTH as f64 / 16.0) as u32).unwrap();
            !near([c.red(), c.green(), c.blue()], BACKGROUND)
        }).count();
        assert!(lit > 40, "only {lit} lit pixels on the text's row");
        assert!(near(px(&p, 0.0, -2.0), BACKGROUND));
    }

    #[test]
    fn graph_with_gaps_draws_without_panicking() {
        let tl = timeline(serde_json::json!({ "steps": [
            { "at": 0, "dur": 0, "do": "add", "id": "ax", "kind": "axes", "w": 12, "h": 6, "xmin": -3, "xmax": 3, "ymin": -3, "ymax": 3 },
            { "at": 0, "dur": 0, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "1/x + sqrt(x)" },
            { "at": 0, "dur": 1, "do": "highlight", "id": "g" }
        ]}));
        let p = renderer().frame(&tl, 0.5);
        let amber = p.pixels().iter().filter(|c| near([c.red(), c.green(), c.blue()], [0xfb, 0xbf, 0x24])).count();
        assert!(amber > 50, "graph should be visible, got {amber} amber pixels");
    }

    #[test]
    fn half_drawn_line_stops_part_way() {
        let tl = timeline(serde_json::json!({ "steps": [{ "at": 0, "dur": 2, "do": "add", "id": "l", "kind": "line", "x": -6, "y": 0, "x2": 6, "y2": 0 }] }));
        let p = renderer().frame(&tl, 1.0);
        assert!(!near(px(&p, -5.0, 0.0), BACKGROUND));
        assert!(near(px(&p, 5.0, 0.0), BACKGROUND));
    }

    #[test]
    fn a_tiny_axes_range_cannot_stall_a_frame() {
        use crate::scene::{Obj, Shape};
        // Built by hand, past the validator, to prove the tick loop itself is bounded.
        let tl = Timeline {
            objects: vec![Obj {
                shape: Shape::Axes { w: 8.0, h: 5.0, xmin: 0.1, xmax: 0.1000000000000001, ymin: -1.0, ymax: 1.0 },
                x: 0.0, y: 0.0, color: [200, 200, 200], fill: false, born: 0.0, grow: 0.0, events: vec![],
            }],
            duration: 1.0,
            skipped: vec![],
        };
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            renderer().frame(&tl, 0.5);
            let _ = tx.send(());
        });
        assert!(rx.recv_timeout(std::time::Duration::from_secs(5)).is_ok(), "frame did not finish");
    }
}
