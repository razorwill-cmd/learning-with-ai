//! The scene description the AI writes, and the checks that turn it into a timeline.
//! Canvas: 16 × 9 units, origin in the centre, y up.

use serde::Deserialize;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub at: f64,
    pub dur: Option<f64>,
    #[serde(rename = "do")]
    pub action: String,
    pub id: String,
    pub kind: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub x2: Option<f64>,
    pub y2: Option<f64>,
    pub w: Option<f64>,
    pub h: Option<f64>,
    pub r: Option<f64>,
    pub size: Option<f64>,
    pub text: Option<String>,
    pub color: Option<String>,
    pub fill: Option<bool>,
    pub on: Option<String>,
    pub expr: Option<String>,
    pub xmin: Option<f64>,
    pub xmax: Option<f64>,
    pub ymin: Option<f64>,
    pub ymax: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    pub steps: Vec<Step>,
}

pub const MAX_STEPS: usize = 80;
pub const MAX_OBJECTS: usize = 40;
pub const MAX_AT: f64 = 40.0;
pub const MAX_DUR: f64 = 5.0;
pub const MAX_COORD: f64 = 20.0;
pub const MAX_TEXT: usize = 80;
const DEFAULT_DUR: f64 = 0.8;

pub type Rgb = [u8; 3];

pub fn palette(name: &str) -> Option<Rgb> {
    Some(match name {
        "cyan" => [0x22, 0xd3, 0xee],
        "amber" => [0xfb, 0xbf, 0x24],
        "white" => [0xf4, 0xf4, 0xf5],
        "emerald" => [0x34, 0xd3, 0x99],
        "rose" => [0xfb, 0x71, 0x85],
        "violet" => [0xa7, 0x8b, 0xfa],
        "grey" | "gray" => [0x9c, 0xa3, 0xaf],
        _ => return None,
    })
}

#[derive(Debug, Clone)]
pub enum Shape {
    Circle { r: f64 },
    Rect { w: f64, h: f64 },
    Dot,
    Line { dx: f64, dy: f64, arrow: bool },
    Text { text: String, size: f64 },
    Axes { w: f64, h: f64, xmin: f64, xmax: f64, ymin: f64, ymax: f64 },
    Graph { axes: usize, expr: crate::expr::Expr },
}

#[derive(Debug, Clone)]
pub enum Change {
    Move { x: f64, y: f64 },
    Recolor(Rgb),
    Highlight,
    FadeOut,
}

#[derive(Debug, Clone)]
pub struct Event {
    pub at: f64,
    pub dur: f64,
    pub change: Change,
}

#[derive(Debug, Clone)]
pub struct Obj {
    pub shape: Shape,
    pub x: f64,
    pub y: f64,
    pub color: Rgb,
    pub fill: bool,
    pub born: f64,
    pub grow: f64,
    pub events: Vec<Event>,
}

#[derive(Debug, Clone)]
pub struct Timeline {
    pub objects: Vec<Obj>,
    pub duration: f64,
    /// Steps left out because they broke a rule (the rest of the scene still plays).
    pub skipped: Vec<String>,
}

pub const MAX_TEXT_TOTAL: usize = 400;

fn num(v: Option<f64>, name: &str, step: &str) -> Result<f64, String> {
    let v = v.ok_or_else(|| format!("{step} needs \"{name}\""))?;
    if !v.is_finite() {
        return Err(format!("{step}: \"{name}\" must be a number"));
    }
    Ok(v)
}

fn coord(v: Option<f64>, name: &str, step: &str) -> Result<f64, String> {
    let v = num(Some(v.unwrap_or(0.0)), name, step)?;
    if v.abs() > MAX_COORD {
        return Err(format!("{step}: \"{name}\" is off the canvas"));
    }
    Ok(v)
}

fn size(v: Option<f64>, name: &str, step: &str, max: f64) -> Result<f64, String> {
    let v = num(v, name, step)?;
    if v <= 0.0 || v > max {
        return Err(format!("{step}: \"{name}\" must be above 0 and at most {max}"));
    }
    Ok(v)
}

fn color(v: &Option<String>, default: Rgb, step: &str) -> Result<Rgb, String> {
    match v {
        None => Ok(default),
        Some(name) => palette(name).ok_or_else(|| format!("{step}: unknown colour \"{name}\"")),
    }
}

fn shape(s: &Step, objects: &[Obj], ids: &[String], label: &str) -> Result<(Shape, Rgb), String> {
    let kind = s.kind.as_deref().ok_or_else(|| format!("{label} needs \"kind\""))?;
    let accent = palette("cyan").unwrap();
    Ok(match kind {
        "circle" => (Shape::Circle { r: size(s.r, "r", label, 10.0)? }, accent),
        "rect" => (Shape::Rect { w: size(s.w, "w", label, 2.0 * MAX_COORD)?, h: size(s.h, "h", label, 2.0 * MAX_COORD)? }, accent),
        "dot" => (Shape::Dot, accent),
        "line" | "arrow" => {
            let (x2, y2) = (coord(Some(num(s.x2, "x2", label)?), "x2", label)?, coord(Some(num(s.y2, "y2", label)?), "y2", label)?);
            let (x, y) = (s.x.unwrap_or(0.0), s.y.unwrap_or(0.0));
            (Shape::Line { dx: x2 - x, dy: y2 - y, arrow: kind == "arrow" }, palette("white").unwrap())
        }
        "text" => {
            let text = s.text.clone().unwrap_or_default();
            let chars = text.chars().count();
            if chars == 0 || chars > MAX_TEXT || text.chars().any(char::is_control) {
                return Err(format!("{label}: text must be 1 to {MAX_TEXT} characters on one line"));
            }
            (Shape::Text { text, size: size(Some(s.size.unwrap_or(0.5)), "size", label, 2.0)? }, palette("white").unwrap())
        }
        "axes" => {
            let (w, h) = (size(s.w, "w", label, 2.0 * MAX_COORD)?, size(s.h, "h", label, 2.0 * MAX_COORD)?);
            let (xmin, xmax, ymin, ymax) = (num(s.xmin, "xmin", label)?, num(s.xmax, "xmax", label)?, num(s.ymin, "ymin", label)?, num(s.ymax, "ymax", label)?);
            let usable = |lo: f64, hi: f64| hi - lo > 1e-6 * 1f64.max(lo.abs()).max(hi.abs());
            if !usable(xmin, xmax) || !usable(ymin, ymax) || [xmin, xmax, ymin, ymax].iter().any(|v| v.abs() > 1e6) {
                return Err(format!("{label}: axes need min clearly below max (within ±1,000,000)"));
            }
            (Shape::Axes { w, h, xmin, xmax, ymin, ymax }, palette("grey").unwrap())
        }
        "graph" => {
            let on = s.on.as_deref().ok_or_else(|| format!("{label} needs \"on\" (an axes id)"))?;
            let axes = ids.iter().position(|i| i == on).filter(|&i| matches!(objects[i].shape, Shape::Axes { .. }));
            let axes = axes.ok_or_else(|| format!("{label}: \"{on}\" is not axes added earlier"))?;
            let expr = crate::expr::parse(s.expr.as_deref().unwrap_or("")).map_err(|e| format!("{label}: {e}"))?;
            (Shape::Graph { axes, expr }, palette("amber").unwrap())
        }
        other => return Err(format!("{label}: unknown kind \"{other}\"")),
    })
}

struct Builder {
    objects: Vec<Obj>,
    /// ids[i] names objects[i]; a faded-out object's id is freed for a new "add".
    ids: Vec<String>,
    text_chars: usize,
    end: f64,
}

impl Builder {
    fn live(&self, id: &str) -> Option<usize> {
        self.ids.iter().position(|i| i == id)
    }

    fn step(&mut self, s: &Step) -> Result<(), String> {
        let label = format!("step \"{}\" ({})", s.id, s.action);
        if !s.at.is_finite() || !(0.0..=MAX_AT).contains(&s.at) {
            return Err(format!("{label}: \"at\" must be 0 to {MAX_AT} seconds"));
        }
        if s.id.is_empty() || s.id.len() > 24 || !s.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
            return Err(format!("{label}: ids are 1 to 24 letters, digits, - or _"));
        }
        let dur = s.dur.unwrap_or(DEFAULT_DUR);
        if !dur.is_finite() || !(0.0..=MAX_DUR).contains(&dur) {
            return Err(format!("{label}: \"dur\" must be 0 to {MAX_DUR} seconds"));
        }
        if s.action == "add" {
            if let Some(i) = self.live(&s.id) {
                let gone = self.objects[i].events.iter().any(|e| matches!(e.change, Change::FadeOut) && e.at + e.dur <= s.at);
                if !gone {
                    return Err(format!("{label}: id is already used"));
                }
            }
            if self.objects.len() >= MAX_OBJECTS {
                return Err(format!("{label}: a scene can have at most {MAX_OBJECTS} objects"));
            }
            let (shape, default) = shape(s, &self.objects, &self.ids, &label)?;
            if let Shape::Text { text, .. } = &shape {
                let n = text.chars().count();
                if self.text_chars + n > MAX_TEXT_TOTAL {
                    return Err(format!("{label}: a scene can have at most {MAX_TEXT_TOTAL} characters of text"));
                }
                self.text_chars += n;
            }
            let obj = Obj {
                shape,
                x: coord(s.x, "x", &label)?,
                y: coord(s.y, "y", &label)?,
                color: color(&s.color, default, &label)?,
                fill: s.fill.unwrap_or(false),
                born: s.at,
                grow: dur,
                events: Vec::new(),
            };
            if let Some(i) = self.live(&s.id) {
                self.ids[i].clear(); // the faded object keeps drawing its fade, under no name
            }
            self.objects.push(obj);
            self.ids.push(s.id.clone());
        } else {
            let change = match s.action.as_str() {
                "move" => Change::Move { x: coord(Some(num(s.x, "x", &label)?), "x", &label)?, y: coord(Some(num(s.y, "y", &label)?), "y", &label)? },
                "recolor" => Change::Recolor(color(&Some(s.color.clone().ok_or_else(|| format!("{label} needs \"color\""))?), [0; 3], &label)?),
                "highlight" => Change::Highlight,
                "fade_out" => Change::FadeOut,
                other => return Err(format!("step \"{}\": unknown action \"{other}\"", s.id)),
            };
            let i = self.live(&s.id).ok_or_else(|| format!("{label}: nothing with this id was added before it"))?;
            self.objects[i].events.push(Event { at: s.at, dur, change });
        }
        self.end = self.end.max(s.at + dur);
        Ok(())
    }
}

/// Builds the timeline. A step that breaks a rule is skipped (and listed); the scene is
/// rejected only when it is empty, too long, or has nothing left to draw.
pub fn validate(scene: &Scene) -> Result<Timeline, String> {
    if scene.steps.is_empty() || scene.steps.len() > MAX_STEPS {
        return Err(format!("a scene needs 1 to {MAX_STEPS} steps"));
    }
    let mut steps: Vec<&Step> = scene.steps.iter().collect();
    // Stable: same-time steps keep their order; NaN times sort last and are skipped there.
    steps.sort_by(|a, b| a.at.total_cmp(&b.at));
    let mut b = Builder { objects: Vec::new(), ids: Vec::new(), text_chars: 0, end: 0.0 };
    let mut skipped = Vec::new();
    for s in steps {
        if let Err(e) = b.step(s) {
            skipped.push(e);
        }
    }
    if b.objects.is_empty() {
        return Err(format!("nothing to draw: {}", skipped.first().map(String::as_str).unwrap_or("no objects")));
    }
    Ok(Timeline { objects: b.objects, duration: ((b.end + 1.0) * 1000.0).round() / 1000.0, skipped })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn sample() -> Scene {
        serde_json::from_value(serde_json::json!({ "steps": [
            { "at": 0, "do": "add", "id": "title", "kind": "text", "x": 0, "y": 3.5, "text": "y = x²", "size": 0.6 },
            { "at": 0.5, "dur": 1.5, "do": "add", "id": "ax", "kind": "axes", "x": 0, "y": -0.5, "w": 10, "h": 6, "xmin": -3, "xmax": 3, "ymin": -1, "ymax": 9 },
            { "at": 2, "dur": 2, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "x^2", "color": "amber" },
            { "at": 4, "do": "add", "id": "d", "kind": "dot", "x": 0, "y": -2, "color": "rose" },
            { "at": 5, "dur": 1, "do": "move", "id": "d", "x": 2, "y": 1 },
            { "at": 6, "do": "highlight", "id": "g" },
            { "at": 7, "do": "recolor", "id": "title", "color": "emerald" },
            { "at": 8, "do": "fade_out", "id": "d" }
        ]})).unwrap()
    }

    fn with(extra: serde_json::Value) -> Result<Timeline, String> {
        let mut s = serde_json::to_value(sample_json()).unwrap();
        s["steps"].as_array_mut().unwrap().push(extra);
        validate(&serde_json::from_value(s).map_err(|e| e.to_string())?)
    }

    fn sample_json() -> serde_json::Value {
        serde_json::json!({ "steps": [
            { "at": 0, "do": "add", "id": "c", "kind": "circle", "r": 1 },
            { "at": 0, "do": "add", "id": "ax", "kind": "axes", "w": 8, "h": 5, "xmin": -2, "xmax": 2, "ymin": -2, "ymax": 2 }
        ]})
    }

    #[test]
    fn sample_scene_is_valid() {
        let tl = validate(&sample()).unwrap();
        assert_eq!(tl.duration, 9.8); // last step ends at 8 + 0.8, plus one second to rest
    }

    /// The extra step was skipped and the rest of the scene still stands.
    fn dropped(extra: serde_json::Value) -> bool {
        matches!(with(extra), Ok(tl) if tl.skipped.len() == 1)
    }

    #[test]
    fn unknown_words_are_skipped() {
        assert!(dropped(serde_json::json!({ "at": 1, "do": "explode", "id": "c" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "svg" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "none" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "recolor", "id": "c", "color": "#ff0000" })));
        assert!(serde_json::from_value::<Scene>(serde_json::json!({ "steps": [{ "at": 0, "do": "add", "id": "a", "code": "x" }] })).is_err());
    }

    #[test]
    fn ids_must_be_new_on_add_and_known_otherwise() {
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "c", "kind": "dot" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "move", "id": "nope", "x": 0, "y": 0 })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "c", "expr": "x" })), "graph must sit on axes");
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "import os" })));
        assert!(matches!(with(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "sin(x)" })), Ok(tl) if tl.skipped.is_empty()));
    }

    #[test]
    fn an_id_can_be_reused_after_it_fades_out() {
        let s: Scene = serde_json::from_value(serde_json::json!({ "steps": [
            { "at": 0, "do": "add", "id": "c", "kind": "circle", "r": 1 },
            { "at": 1, "do": "fade_out", "id": "c" },
            { "at": 2, "do": "add", "id": "c", "kind": "dot" },
            { "at": 3, "do": "move", "id": "c", "x": 1, "y": 1 }
        ]})).unwrap();
        let tl = validate(&s).unwrap();
        assert!(tl.skipped.is_empty(), "{:?}", tl.skipped);
        assert_eq!(tl.objects.len(), 2);
        assert_eq!(tl.objects[1].events.len(), 1, "the move goes to the new dot");
    }

    #[test]
    fn a_step_cannot_act_before_its_object_exists() {
        let s: Scene = serde_json::from_value(serde_json::json!({ "steps": [
            { "at": 2, "do": "add", "id": "c", "kind": "circle", "r": 1 },
            { "at": 1, "do": "fade_out", "id": "c" }
        ]})).unwrap();
        assert_eq!(validate(&s).unwrap().skipped.len(), 1);
    }

    #[test]
    fn limits_skip_the_step() {
        assert!(dropped(serde_json::json!({ "at": 41, "do": "add", "id": "z", "kind": "dot" })));
        assert!(dropped(serde_json::json!({ "at": 1, "dur": 6, "do": "add", "id": "z", "kind": "dot" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "dot", "x": 21 })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "text", "text": "a".repeat(81) })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "text", "text": "two\nlines" })));
        assert!(with(serde_json::json!({ "at": f64::NAN, "do": "add", "id": "z", "kind": "dot" })).is_err(), "NaN arrives as null: not a scene");
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "bad id!", "kind": "dot" })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "axes", "w": 4, "h": 4, "xmin": 2, "xmax": 1, "ymin": 0, "ymax": 1 })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "circle" })), "circle needs r");
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "circle", "r": 0 })));
    }

    #[test]
    fn axes_need_a_usable_range() {
        // A range a few float steps wide once made the tick loop spin forever.
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "axes", "w": 8, "h": 5, "xmin": 0.1, "xmax": 0.1000000000000001, "ymin": -1, "ymax": 1 })));
        assert!(dropped(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "axes", "w": 8, "h": 5, "xmin": -1, "xmax": 1, "ymin": 1e5, "ymax": 100000.00001 })));
    }

    #[test]
    fn text_is_capped_across_the_scene() {
        let steps: Vec<_> = (0..6).map(|i| serde_json::json!({ "at": 0, "do": "add", "id": format!("t{i}"), "kind": "text", "text": "W".repeat(80) })).collect();
        let tl = validate(&serde_json::from_value(serde_json::json!({ "steps": steps })).unwrap()).unwrap();
        assert_eq!(tl.objects.len(), 5, "400 characters in all");
        assert_eq!(tl.skipped.len(), 1);
    }

    #[test]
    fn whole_scene_limits() {
        let many: Vec<_> = (0..41).map(|i| serde_json::json!({ "at": 0, "do": "add", "id": format!("o{i}"), "kind": "dot" })).collect();
        let tl = validate(&serde_json::from_value(serde_json::json!({ "steps": many })).unwrap()).unwrap();
        assert_eq!((tl.objects.len(), tl.skipped.len()), (40, 1), "objects past 40 are skipped");
        let steps: Vec<_> = std::iter::once(serde_json::json!({ "at": 0, "do": "add", "id": "d", "kind": "dot" }))
            .chain((0..80).map(|_| serde_json::json!({ "at": 1, "do": "highlight", "id": "d" }))).collect();
        assert!(validate(&serde_json::from_value(serde_json::json!({ "steps": steps })).unwrap()).is_err(), "too many steps");
        assert!(validate(&Scene { steps: vec![] }).is_err());
        let nothing: Scene = serde_json::from_value(serde_json::json!({ "steps": [{ "at": 0, "do": "add", "id": "z", "kind": "svg" }] })).unwrap();
        assert!(validate(&nothing).is_err(), "nothing left to draw");
    }
}
