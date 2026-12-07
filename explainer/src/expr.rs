//! A tiny maths language for graph functions: numbers, x, pi, e, + - * / ^,
//! parentheses, unary minus and a few named functions. Nothing else parses.

pub const MAX_LEN: usize = 120;
const MAX_DEPTH: usize = 32;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Func {
    Sin,
    Cos,
    Tan,
    Exp,
    Sqrt,
    Abs,
    Ln,
}

#[derive(Debug, Clone)]
pub enum Expr {
    Num(f64),
    X,
    Neg(Box<Expr>),
    Bin(char, Box<Expr>, Box<Expr>),
    Call(Func, Box<Expr>),
}

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Num(f64),
    Ident(String),
    Op(char),
}

fn tokens(src: &str) -> Result<Vec<Tok>, String> {
    let mut out = Vec::new();
    let chars: Vec<char> = src.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
        } else if c.is_ascii_digit() || c == '.' {
            let start = i;
            let mut dot = false;
            while i < chars.len() && (chars[i].is_ascii_digit() || (chars[i] == '.' && !dot)) {
                dot |= chars[i] == '.';
                i += 1;
            }
            let text: String = chars[start..i].iter().collect();
            let n: f64 = text.parse().map_err(|_| format!("bad number \"{text}\""))?;
            out.push(Tok::Num(n));
        } else if c.is_ascii_alphabetic() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_alphabetic() {
                i += 1;
            }
            out.push(Tok::Ident(chars[start..i].iter().collect()));
        } else if "+-*/^()".contains(c) {
            out.push(Tok::Op(c));
            i += 1;
        } else {
            return Err(format!("\"{c}\" is not allowed in a function"));
        }
    }
    Ok(out)
}

struct Parser {
    toks: Vec<Tok>,
    pos: usize,
    depth: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Tok> {
        self.toks.get(self.pos)
    }

    fn eat(&mut self, op: char) -> bool {
        if self.peek() == Some(&Tok::Op(op)) {
            self.pos += 1;
            true
        } else {
            false
        }
    }

    fn enter(&mut self) -> Result<(), String> {
        self.depth += 1;
        if self.depth > MAX_DEPTH { Err("function is nested too deeply".into()) } else { Ok(()) }
    }

    fn sum(&mut self) -> Result<Expr, String> {
        self.enter()?;
        let mut left = self.product()?;
        loop {
            let op = if self.eat('+') { '+' } else if self.eat('-') { '-' } else { break };
            left = Expr::Bin(op, Box::new(left), Box::new(self.product()?));
        }
        self.depth -= 1;
        Ok(left)
    }

    fn product(&mut self) -> Result<Expr, String> {
        let mut left = self.unary()?;
        loop {
            let op = if self.eat('*') {
                '*'
            } else if self.eat('/') {
                '/'
            } else if matches!(self.peek(), Some(Tok::Ident(_)) | Some(Tok::Op('('))) {
                '*' // implicit: 2x, 3(x+1), x sin(x)
            } else {
                break;
            };
            left = Expr::Bin(op, Box::new(left), Box::new(self.unary()?));
        }
        Ok(left)
    }

    fn unary(&mut self) -> Result<Expr, String> {
        if self.eat('-') {
            self.enter()?;
            let inner = self.unary()?;
            self.depth -= 1;
            return Ok(Expr::Neg(Box::new(inner)));
        }
        if self.eat('+') {
            return self.unary();
        }
        let base = self.primary()?;
        if self.eat('^') {
            self.enter()?;
            let exp = self.unary()?; // right-associative; allows 2^-1
            self.depth -= 1;
            return Ok(Expr::Bin('^', Box::new(base), Box::new(exp)));
        }
        Ok(base)
    }

    fn primary(&mut self) -> Result<Expr, String> {
        match self.toks.get(self.pos).cloned() {
            Some(Tok::Num(n)) => {
                self.pos += 1;
                Ok(Expr::Num(n))
            }
            Some(Tok::Op('(')) => {
                self.pos += 1;
                let e = self.sum()?;
                if !self.eat(')') {
                    return Err("missing \")\"".into());
                }
                Ok(e)
            }
            Some(Tok::Ident(name)) => {
                self.pos += 1;
                let func = match name.as_str() {
                    "x" => return Ok(Expr::X),
                    "pi" => return Ok(Expr::Num(std::f64::consts::PI)),
                    "e" => return Ok(Expr::Num(std::f64::consts::E)),
                    "sin" => Func::Sin,
                    "cos" => Func::Cos,
                    "tan" => Func::Tan,
                    "exp" => Func::Exp,
                    "sqrt" => Func::Sqrt,
                    "abs" => Func::Abs,
                    "ln" => Func::Ln,
                    _ => return Err(format!("unknown name \"{name}\"")),
                };
                if !self.eat('(') {
                    return Err(format!("{name} needs brackets, like {name}(x)"));
                }
                let arg = self.sum()?;
                if !self.eat(')') {
                    return Err("missing \")\"".into());
                }
                Ok(Expr::Call(func, Box::new(arg)))
            }
            _ => Err("function is incomplete".into()),
        }
    }
}

pub fn parse(src: &str) -> Result<Expr, String> {
    if src.trim().is_empty() || src.len() > MAX_LEN {
        return Err(format!("function must be 1 to {MAX_LEN} characters"));
    }
    let mut p = Parser { toks: tokens(src)?, pos: 0, depth: 0 };
    let e = p.sum()?;
    if p.pos != p.toks.len() {
        return Err("unexpected text after the function".into());
    }
    Ok(e)
}

impl Expr {
    pub fn eval(&self, x: f64) -> f64 {
        match self {
            Expr::Num(n) => *n,
            Expr::X => x,
            Expr::Neg(a) => -a.eval(x),
            Expr::Bin(op, a, b) => {
                let (a, b) = (a.eval(x), b.eval(x));
                match op {
                    '+' => a + b,
                    '-' => a - b,
                    '*' => a * b,
                    '/' => a / b,
                    _ => a.powf(b),
                }
            }
            Expr::Call(f, a) => {
                let a = a.eval(x);
                match f {
                    Func::Sin => a.sin(),
                    Func::Cos => a.cos(),
                    Func::Tan => a.tan(),
                    Func::Exp => a.exp(),
                    Func::Sqrt => a.sqrt(),
                    Func::Abs => a.abs(),
                    Func::Ln => a.ln(),
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(src: &str, x: f64) -> f64 {
        parse(src).unwrap_or_else(|e| panic!("{src}: {e}")).eval(x)
    }

    #[test]
    fn evaluates_basics() {
        assert!((at("sin(pi/2)", 0.0) - 1.0).abs() < 1e-12);
        assert_eq!(at("2^3^2", 0.0), 512.0);
        assert_eq!(at("-x^2", 3.0), -9.0);
        assert_eq!(at("2*x + 1", 4.0), 9.0);
        assert_eq!(at("(x - 1) / 2", 5.0), 2.0);
        assert!((at("exp(1) - e", 0.0)).abs() < 1e-12);
        assert_eq!(at("abs(-3.5)", 0.0), 3.5);
        assert!((at("ln(e^2)", 0.0) - 2.0).abs() < 1e-12);
        assert_eq!(at("0.5x", 4.0), 2.0); // implicit multiplication after a number
    }

    #[test]
    fn bad_maths_is_nan_not_panic() {
        assert!(at("sqrt(x)", -1.0).is_nan());
        assert!(!at("1/x", 0.0).is_finite());
    }

    #[test]
    fn rejects_anything_else() {
        for bad in ["foo(x)", "x;", "", "x +", "((x)", "y", "__import__", "sin x", "1..2"] {
            assert!(parse(bad).is_err(), "{bad:?} should be rejected");
        }
        assert!(parse(&"x+".repeat(70).trim_end_matches('+').to_string()).is_err(), "too long");
        assert!(parse(&format!("{}x{}", "(".repeat(40), ")".repeat(40))).is_err(), "too deep");
    }
}
