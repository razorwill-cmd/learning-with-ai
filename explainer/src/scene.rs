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
}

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
            if xmin >= xmax || ymin >= ymax || [xmin, xmax, ymin, ymax].iter().any(|v| v.abs() > 1e6) {
                return Err(format!("{label}: axes need min below max (within ±1,000,000)"));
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

pub fn validate(scene: &Scene) -> Result<Timeline, String> {
    if scene.steps.is_empty() || scene.steps.len() > MAX_STEPS {
        return Err(format!("a scene needs 1 to {MAX_STEPS} steps"));
    }
    let mut steps: Vec<&Step> = scene.steps.iter().collect();
    for s in &steps {
        if !s.at.is_finite() || !(0.0..=MAX_AT).contains(&s.at) {
            return Err(format!("step \"{}\": \"at\" must be 0 to {MAX_AT} seconds", s.id));
        }
    }
    steps.sort_by(|a, b| a.at.total_cmp(&b.at)); // stable: same-time steps keep their order

    let mut objects: Vec<Obj> = Vec::new();
    let mut ids: Vec<String> = Vec::new();
    let mut end: f64 = 0.0;
    for s in steps {
        let label = format!("step \"{}\" ({})", s.id, s.action);
        if s.id.is_empty() || s.id.len() > 24 || !s.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
            return Err(format!("{label}: ids are 1 to 24 letters, digits, - or _"));
        }
        let dur = s.dur.unwrap_or(DEFAULT_DUR);
        if !dur.is_finite() || !(0.0..=MAX_DUR).contains(&dur) {
            return Err(format!("{label}: \"dur\" must be 0 to {MAX_DUR} seconds"));
        }
        end = end.max(s.at + dur);
        if s.action == "add" {
            if ids.contains(&s.id) {
                return Err(format!("{label}: id is already used"));
            }
            if objects.len() >= MAX_OBJECTS {
                return Err(format!("a scene can have at most {MAX_OBJECTS} objects"));
            }
            let (shape, default) = shape(s, &objects, &ids, &label)?;
            objects.push(Obj {
                shape,
                x: coord(s.x, "x", &label)?,
                y: coord(s.y, "y", &label)?,
                color: color(&s.color, default, &label)?,
                fill: s.fill.unwrap_or(false),
                born: s.at,
                grow: dur,
                events: Vec::new(),
            });
            ids.push(s.id.clone());
            continue;
        }
        let change = match s.action.as_str() {
            "move" => Change::Move { x: coord(Some(num(s.x, "x", &label)?), "x", &label)?, y: coord(Some(num(s.y, "y", &label)?), "y", &label)? },
            "recolor" => Change::Recolor(color(&Some(s.color.clone().ok_or_else(|| format!("{label} needs \"color\""))?), [0; 3], &label)?),
            "highlight" => Change::Highlight,
            "fade_out" => Change::FadeOut,
            other => return Err(format!("step \"{}\": unknown action \"{other}\"", s.id)),
        };
        let i = ids.iter().position(|i| *i == s.id).ok_or_else(|| format!("{label}: nothing with this id was added before it"))?;
        objects[i].events.push(Event { at: s.at, dur, change });
    }
    Ok(Timeline { objects, duration: ((end + 1.0) * 1000.0).round() / 1000.0 })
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

    #[test]
    fn unknown_words_are_rejected() {
        assert!(with(serde_json::json!({ "at": 1, "do": "explode", "id": "c" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "svg" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "recolor", "id": "c", "color": "#ff0000" })).is_err());
        assert!(serde_json::from_value::<Scene>(serde_json::json!({ "steps": [{ "at": 0, "do": "add", "id": "a", "code": "x" }] })).is_err());
    }

    #[test]
    fn ids_must_be_new_on_add_and_known_otherwise() {
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "c", "kind": "dot" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "move", "id": "nope", "x": 0, "y": 0 })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "c", "expr": "x" })).is_err(), "graph must sit on axes");
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "import os" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "sin(x)" })).is_ok());
    }

    #[test]
    fn a_step_cannot_act_before_its_object_exists() {
        let s: Scene = serde_json::from_value(serde_json::json!({ "steps": [
            { "at": 2, "do": "add", "id": "c", "kind": "circle", "r": 1 },
            { "at": 1, "do": "fade_out", "id": "c" }
        ]})).unwrap();
        assert!(validate(&s).is_err());
    }

    #[test]
    fn limits_are_enforced() {
        assert!(with(serde_json::json!({ "at": 41, "do": "add", "id": "z", "kind": "dot" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "dur": 6, "do": "add", "id": "z", "kind": "dot" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "dot", "x": 21 })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "text", "text": "a".repeat(81) })).is_err());
        assert!(with(serde_json::json!({ "at": f64::NAN, "do": "add", "id": "z", "kind": "dot" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "bad id!", "kind": "dot" })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "axes", "w": 4, "h": 4, "xmin": 2, "xmax": 1, "ymin": 0, "ymax": 1 })).is_err());
        assert!(with(serde_json::json!({ "at": 1, "do": "add", "id": "z", "kind": "circle" })).is_err(), "circle needs r");
        let many: Vec<_> = (0..41).map(|i| serde_json::json!({ "at": 0, "do": "add", "id": format!("o{i}"), "kind": "dot" })).collect();
        assert!(validate(&serde_json::from_value(serde_json::json!({ "steps": many })).unwrap()).is_err(), "too many objects");
        let steps: Vec<_> = std::iter::once(serde_json::json!({ "at": 0, "do": "add", "id": "d", "kind": "dot" }))
            .chain((0..80).map(|_| serde_json::json!({ "at": 1, "do": "highlight", "id": "d" }))).collect();
        assert!(validate(&serde_json::from_value(serde_json::json!({ "steps": steps })).unwrap()).is_err(), "too many steps");
        assert!(validate(&Scene { steps: vec![] }).is_err());
    }
}
