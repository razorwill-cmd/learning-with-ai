// Lightweight, zero-dependency request schema validator (throws { status: 400 } on failure).
export type Validator<T> = (val: unknown, field?: string) => T;

const bad = (message: string) => Object.assign(new Error(message), { status: 400 });

export const v = {
  string: (opts: { min?: number; max?: number; trim?: boolean; message?: string } = {}): Validator<string> =>
    (val, field = 'Field') => {
      if (typeof val !== 'string') throw bad(opts.message || `${field} must be text.`);
      const s = opts.trim === false ? val : val.trim();
      if (opts.min !== undefined && s.length < opts.min) throw bad(opts.message || `${field} is too short.`);
      return opts.max !== undefined ? s.slice(0, opts.max) : s;
    },

  email: (message = 'Enter a valid email address.'): Validator<string> =>
    (val) => {
      if (typeof val !== 'string') throw bad(message);
      const s = val.trim().slice(0, 200).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad(message);
      return s;
    },

  password: (message = 'Password must be between 8 and 72 characters.'): Validator<string> =>
    (val) => {
      if (typeof val !== 'string' || val.length < 8 || Buffer.byteLength(val) > 72) throw bad(message);
      return val;
    },

  oneOf: <const T extends readonly string[]>(choices: T, message?: string): Validator<T[number]> =>
    (val, field = 'Value') => {
      if (typeof val !== 'string' || !choices.includes(val)) {
        throw bad(message || `${field} must be one of: ${choices.join(', ')}.`);
      }
      return val as T[number];
    },

  boolean: (message?: string): Validator<boolean> =>
    (val, field = 'Field') => {
      if (typeof val !== 'boolean') throw bad(message || `${field} must be true or false.`);
      return val;
    },

  optional: <T>(inner: Validator<T>): Validator<T | undefined> =>
    (val, field) => (val === undefined || val === null ? undefined : inner(val, field)),

  array: <T>(item: Validator<T>, opts: { max?: number; message?: string } = {}): Validator<T[]> =>
    (val, field = 'List') => {
      if (!Array.isArray(val) || (opts.max !== undefined && val.length > opts.max)) {
        throw bad(opts.message || `${field} is invalid.`);
      }
      return val.map((x, i) => item(x, `${field}[${i}]`));
    },

  object: <S extends Record<string, Validator<any>>>(shape: S): Validator<{ [K in keyof S]: ReturnType<S[K]> }> =>
    (val) => {
      const obj = val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(shape)) {
        out[key] = shape[key](obj[key], key);
      }
      return out as { [K in keyof S]: ReturnType<S[K]> };
    },
};

export const parseBody = <T>(schema: Validator<T>, body: unknown): T => schema(body);
