/**
 * Deterministic client-side coding lab.
 * JS/TS run through a sandboxed interpreter (no eval / Function).
 * Python, Ruby, C++, Swift, SQL, HTML, and CSS use AST / pattern evaluators.
 */

export const CODING_LANGUAGES = [
  "python",
  "javascript",
  "typescript",
  "html",
  "css",
  "ruby",
  "cpp",
  "swift",
  "sql",
] as const;

export type CodingLanguage = (typeof CODING_LANGUAGES)[number];

export type HighlightSpan = { text: string; kind: "plain" | "keyword" | "string" | "number" | "comment" | "punct" };

export type RunError = {
  line: number;
  message: string;
  explanation: string;
};

export type RunResult = {
  ok: boolean;
  language: CodingLanguage;
  output: string;
  preview?: string;
  error?: RunError;
  steps: number;
};

export type CodingChallenge = {
  id: string;
  language: CodingLanguage;
  track: "guided" | "debug";
  title: string;
  prompt: string;
  starter: string;
  expectedOutput: string;
  hint: string;
  lesson: string;
  bugLine?: number;
  bugHint?: string;
  points: number;
};

export type ChallengeVerdict = {
  passed: boolean;
  run: RunResult;
  expectedOutput: string;
  actualOutput: string;
  highlightLines: number[];
  explanation: string;
  pointsAwarded: number;
  streak: number;
};

export type ScoreState = {
  points: number;
  streak: number;
  bestStreak: number;
  solved: string[];
};

export const MAX_SOURCE = 4096;
const MAX_RANGE = 1024;
const MAX_STEPS = 4000;
const MAX_DEPTH = 32;

function rangeSize(start: number, end: number, line: number) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end - start > MAX_RANGE)
    throw new LabError(line, "Range is outside the practice limit.", "Use safe whole numbers and at most 1,024 items.");
  return Math.max(0, end - start);
}
const MAX_OUTPUT = 4000;
const BANNED = new Set([
  "eval",
  "Function",
  "require",
  "import",
  "fetch",
  "process",
  "globalThis",
  "window",
  "document",
  "XMLHttpRequest",
  "setTimeout",
  "setInterval",
  "WebAssembly",
]);

type Value = number | string | boolean | null | Value[];

type Token = {
  kind: "num" | "str" | "id" | "kw" | "op" | "punc" | "nl" | "indent" | "dedent" | "eof";
  value: string;
  line: number;
};

class LabError extends Error {
  line: number;
  explanation: string;
  constructor(line: number, message: string, explanation: string) {
    super(message);
    this.line = line;
    this.explanation = explanation;
  }
}

const KEYWORDS = new Set([
  "if", "else", "elif", "while", "for", "in", "range", "def", "function", "func",
  "return", "print", "puts", "True", "False", "None", "true", "false", "null",
  "nil", "and", "or", "not", "let", "const", "var", "int", "float", "double",
  "string", "bool", "void", "auto", "cout", "endl", "std", "using", "namespace",
  "include", "main", "end", "then", "do", "console", "log", "of",
]);

export function languageLabel(language: CodingLanguage) {
  switch (language) {
    case "python": return "Python";
    case "javascript": return "JavaScript";
    case "typescript": return "TypeScript";
    case "html": return "HTML";
    case "css": return "CSS";
    case "ruby": return "Ruby";
    case "cpp": return "C++";
    case "swift": return "Swift";
    case "sql": return "SQL";
  }
}

export type LanguageDraftMap = Partial<Record<CodingLanguage, string>>;

export function emptyLanguageDrafts(): LanguageDraftMap {
  return {};
}

export function rememberLanguageDraft(
  drafts: LanguageDraftMap,
  language: CodingLanguage,
  source: string,
): LanguageDraftMap {
  return { ...drafts, [language]: source };
}

export function languageDraftOrStarter(drafts: LanguageDraftMap, language: CodingLanguage): string {
  const saved = drafts[language];
  return typeof saved === "string" ? saved : starterProgram(language);
}

export function resetLanguageDraft(
  drafts: LanguageDraftMap,
  language: CodingLanguage,
  starter = starterProgram(language),
): { drafts: LanguageDraftMap; source: string } {
  return { drafts: { ...drafts, [language]: starter }, source: starter };
}

export function firstChallengeId(language: CodingLanguage): string | null {
  return challengesFor(language)[0]?.id ?? null;
}

export function challengeRequiredMessage() {
  return "Pick a challenge first, then tap Check my answer.";
}

export function challengeChipLabel(item: Pick<CodingChallenge, "track" | "title">) {
  return `${item.track === "debug" ? "Fix the bug" : "Try it"} · ${item.title}`;
}

export function starterProgram(language: CodingLanguage) {
  switch (language) {
    case "python":
      return 'print("Night Studio")\nprint(2 + 3)';
    case "javascript":
      return 'console.log("Night Studio");\nconsole.log(2 + 3);';
    case "typescript":
      return 'const studio: string = "Night Studio";\nconsole.log(studio);\nconsole.log(2 + 3);';
    case "html":
      return "<h1>Night Studio</h1>\n<p>Read the error. Change one thing.</p>";
    case "css":
      return "h1 {\n  color: gold;\n  font-size: 28px;\n}\np {\n  color: ivory;\n}";
    case "ruby":
      return 'puts "Night Studio"\nputs 2 + 3';
    case "cpp":
      return '#include <iostream>\nusing namespace std;\nint main() {\n  cout << "Night Studio" << endl;\n  cout << 2 + 3 << endl;\n  return 0;\n}';
    case "swift":
      return 'print("Night Studio")\nprint(2 + 3)';
    case "sql":
      return "SELECT name, planet FROM moons WHERE planet = 'Jupiter' ORDER BY name;";
  }
}

function normalizeNewlines(source: string) {
  return source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function stripComments(source: string, language: CodingLanguage) {
  const lines = normalizeNewlines(source).split("\n");
  return lines.map((line) => {
    if (language === "python" || language === "ruby") {
      let out = "";
      let quote: string | null = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
          out += ch;
          if (ch === quote && line[i - 1] !== "\\") quote = null;
          continue;
        }
        if (ch === "'" || ch === '"') {
          quote = ch;
          out += ch;
          continue;
        }
        if (ch === "#") break;
        out += ch;
      }
      return out;
    }
    if (language === "sql") {
      const idx = line.indexOf("--");
      return idx >= 0 ? line.slice(0, idx) : line;
    }
    if (language === "html" || language === "css") return line;
    let out = "";
    let quote: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        out += ch;
        if (ch === quote && line[i - 1] !== "\\") quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        out += ch;
        continue;
      }
      if (ch === "/" && line[i + 1] === "/") break;
      out += ch;
    }
    return out;
  }).join("\n");
}

function stripBlockComments(source: string) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "));
}

function stripHtmlComments(source: string) {
  return source.replace(/<!--[\s\S]*?-->/g, (block) => block.replace(/[^\n]/g, " "));
}

function preprocess(source: string, language: CodingLanguage) {
  let text = language === "html" ? stripHtmlComments(source) : stripComments(stripBlockComments(source), language);
  if (language === "typescript") {
    text = text.replace(/:\s*[A-Za-z_][\w.<>,\s\[\]]*(?=\s*[=,)\n;{])/g, "");
  }
  if (language === "javascript" || language === "typescript") {
    text = text.replace(/\bconsole\.log\b/g, "print");
    text = text.replace(/\b(let|const|var)\s+/g, "");
    text = text.replace(/===/g, "==").replace(/!==/g, "!=");
  }
  if (language === "ruby") {
    text = text.replace(/\bputs\b/g, "print");
    text = text.replace(/\bnil\b/g, "None");
    text = text.replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False");
    text = text.replace(/^\s*end\s*$/gm, "");
  }
  if (language === "swift") {
    text = text.replace(/\b(let|var)\s+/g, "");
  }
  if (language === "cpp") {
    text = text.replace(/#include[^\n]*/g, "");
    text = text.replace(/\busing\s+namespace\s+std\s*;/g, "");
    text = text.replace(/\bstd::/g, "");
    text = text.replace(/\b(int|float|double|string|bool|void|auto)\s+/g, "");
    text = text.replace(/\bmain\s*\(\s*\)\s*\{/g, "{");
    text = text.replace(/\breturn\s+0\s*;/g, "");
    text = text.replace(/cout\s*<<\s*endl\s*;/g, 'print("");');
    text = text.replace(/cout\s*<<\s*([^;]+);/g, (_, expr: string) => {
      const parts = expr.split("<<").map((part) => part.trim()).filter((part) => part && part !== "endl");
      return `print(${parts.join(", ")});`;
    });
  }
  if (language === "python") {
    text = text.replace(/\bTrue\b/g, "True").replace(/\bFalse\b/g, "False");
  }
  return text;
}

function tokenize(source: string, indentMode: boolean): Token[] {
  const tokens: Token[] = [];
  const lines = normalizeNewlines(source).split("\n");
  const indentStack = [0];
  for (let lineNo = 1; lineNo <= lines.length; lineNo++) {
    const raw = lines[lineNo - 1];
    if (indentMode) {
      if (!raw.trim()) continue;
      const indent = raw.match(/^ */)?.[0].length ?? 0;
      if (indent > indentStack[indentStack.length - 1]) {
        indentStack.push(indent);
        tokens.push({ kind: "indent", value: "", line: lineNo });
      } else {
        while (indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ kind: "dedent", value: "", line: lineNo });
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          throw new LabError(lineNo, "Indentation does not match an earlier block.", "Each nested block must line up with the block that opened it. Check the spaces at the start of this line.");
        }
      }
    }
    let i = indentMode ? (raw.match(/^ */)?.[0].length ?? 0) : 0;
    while (i < raw.length) {
      const ch = raw[i];
      if (ch === " " || ch === "\t") {
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        let value = "";
        i += 1;
        while (i < raw.length && raw[i] !== quote) {
          if (raw[i] === "\\" && i + 1 < raw.length) {
            value += raw[i + 1];
            i += 2;
            continue;
          }
          value += raw[i];
          i += 1;
        }
        if (raw[i] !== quote) {
          throw new LabError(lineNo, "This string is missing its closing quote.", "A string starts and ends with the same quote mark. Add the missing quote on this line.");
        }
        i += 1;
        tokens.push({ kind: "str", value, line: lineNo });
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(raw[i + 1] ?? ""))) {
        let value = ch;
        i += 1;
        while (i < raw.length && /[0-9.]/.test(raw[i])) {
          value += raw[i];
          i += 1;
        }
        tokens.push({ kind: "num", value, line: lineNo });
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let value = ch;
        i += 1;
        while (i < raw.length && /[A-Za-z0-9_]/.test(raw[i])) {
          value += raw[i];
          i += 1;
        }
        tokens.push({ kind: KEYWORDS.has(value) ? "kw" : "id", value, line: lineNo });
        continue;
      }
      const two = raw.slice(i, i + 2);
      if (["==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "**"].includes(two)) {
        tokens.push({ kind: "op", value: two, line: lineNo });
        i += 2;
        continue;
      }
      if ("+-*/%<>=!".includes(ch)) {
        tokens.push({ kind: "op", value: ch, line: lineNo });
        i += 1;
        continue;
      }
      if ("()[]{},;:.".includes(ch)) {
        tokens.push({ kind: "punc", value: ch, line: lineNo });
        i += 1;
        continue;
      }
      throw new LabError(lineNo, `Unexpected character "${ch}".`, `The runner does not understand "${ch}" on this line. Remove it or replace it with a supported symbol.`);
    }
    tokens.push({ kind: "nl", value: "\n", line: lineNo });
  }
  if (indentMode) {
    while (indentStack.length > 1) {
      indentStack.pop();
      tokens.push({ kind: "dedent", value: "", line: lines.length });
    }
  }
  tokens.push({ kind: "eof", value: "", line: lines.length });
  return tokens;
}

type Expr =
  | { type: "literal"; value: Value; line: number }
  | { type: "name"; name: string; line: number }
  | { type: "unary"; op: string; expr: Expr; line: number }
  | { type: "binary"; op: string; left: Expr; right: Expr; line: number }
  | { type: "call"; callee: string; args: Expr[]; line: number }
  | { type: "index"; target: Expr; index: Expr; line: number }
  | { type: "list"; items: Expr[]; line: number };

type Stmt =
  | { type: "print"; args: Expr[]; line: number }
  | { type: "assign"; name: string; expr: Expr; line: number }
  | { type: "expr"; expr: Expr; line: number }
  | { type: "if"; clauses: { test: Expr | null; body: Stmt[] }[]; line: number }
  | { type: "while"; test: Expr; body: Stmt[]; line: number }
  | { type: "forRange"; name: string; start: Expr; end: Expr; body: Stmt[]; line: number }
  | { type: "forEach"; name: string; iterable: Expr; body: Stmt[]; line: number }
  | { type: "func"; name: string; params: string[]; body: Stmt[]; line: number }
  | { type: "return"; expr: Expr | null; line: number }
  | { type: "block"; body: Stmt[]; line: number };

class Parser {
  tokens: Token[];
  i = 0;
  indentMode: boolean;
  constructor(tokens: Token[], indentMode: boolean) {
    this.tokens = tokens;
    this.indentMode = indentMode;
  }
  peek(offset = 0) {
    return this.tokens[Math.min(this.i + offset, this.tokens.length - 1)];
  }
  eat() {
    const token = this.peek();
    this.i += 1;
    return token;
  }
  skipNl() {
    while (this.peek().kind === "nl") this.eat();
  }
  match(kind: Token["kind"], value?: string) {
    const token = this.peek();
    if (token.kind !== kind) return false;
    if (value != null && token.value !== value) return false;
    this.eat();
    return true;
  }
  expect(kind: Token["kind"], value: string | undefined, message: string, explanation: string) {
    const token = this.peek();
    if (token.kind !== kind || (value != null && token.value !== value)) {
      throw new LabError(token.line, message, explanation);
    }
    return this.eat();
  }
  parseProgram(): Stmt[] {
    const body: Stmt[] = [];
    this.skipNl();
    while (this.peek().kind !== "eof") {
      body.push(this.parseStatement());
      this.skipNl();
    }
    return body;
  }
  parseBlock(): Stmt[] {
    if (this.indentMode) {
      this.skipNl();
      this.expect("indent", undefined, "This block needs an indented body.", "After a colon, the next lines must be indented so the runner knows they belong to the block.");
      const body: Stmt[] = [];
      while (this.peek().kind !== "dedent" && this.peek().kind !== "eof") {
        body.push(this.parseStatement());
        this.skipNl();
      }
      this.match("dedent");
      return body;
    }
    this.skipNl();
    if (this.match("punc", "{")) {
      const body: Stmt[] = [];
      this.skipNl();
      while (!this.match("punc", "}") && this.peek().kind !== "eof") {
        body.push(this.parseStatement());
        this.skipNl();
      }
      return body;
    }
    return [this.parseStatement()];
  }
  parseStatement(): Stmt {
    this.skipNl();
    const token = this.peek();
    if (token.kind === "kw" && token.value === "print") {
      this.eat();
      const args: Expr[] = [];
      if (this.match("punc", "(")) {
        if (!this.match("punc", ")")) {
          args.push(this.parseExpr());
          while (this.match("punc", ",")) args.push(this.parseExpr());
          this.expect("punc", ")", "print is missing a closing parenthesis.", "Every opening ( needs a matching ). Add ) at the end of the print call.");
        }
      } else {
        args.push(this.parseExpr());
        while (this.match("punc", ",")) args.push(this.parseExpr());
      }
      this.match("punc", ";");
      return { type: "print", args, line: token.line };
    }
    if (token.kind === "kw" && (token.value === "if")) {
      this.eat();
      if (!this.indentMode) this.match("punc", "(");
      const test = this.parseExpr();
      if (!this.indentMode) this.match("punc", ")");
      if (this.indentMode) this.expect("punc", ":", "This if header needs a colon.", "In Python and Ruby, write if condition: and then indent the body.");
      else this.match("punc", ":");
      const clauses: { test: Expr | null; body: Stmt[] }[] = [{ test, body: this.parseBlock() }];
      this.skipNl();
      while (this.peek().kind === "kw" && (this.peek().value === "elif" || this.peek().value === "else")) {
        const branch = this.eat();
        if (branch.value === "else") {
          if (this.peek().kind === "kw" && this.peek().value === "if") this.eat();
          if (!this.indentMode && this.peek().value === "(") {
            this.eat();
            const elseIf = this.parseExpr();
            this.match("punc", ")");
            this.match("punc", ":");
            clauses.push({ test: elseIf, body: this.parseBlock() });
          } else {
            if (this.indentMode) this.expect("punc", ":", "else needs a colon.", "Write else: and indent the body.");
            else this.match("punc", ":");
            clauses.push({ test: null, body: this.parseBlock() });
            break;
          }
        } else {
          const elifTest = this.parseExpr();
          if (this.indentMode) this.expect("punc", ":", "elif needs a colon.", "Write elif condition: and indent the body.");
          else this.match("punc", ":");
          clauses.push({ test: elifTest, body: this.parseBlock() });
        }
        this.skipNl();
      }
      return { type: "if", clauses, line: token.line };
    }
    if (token.kind === "kw" && token.value === "while") {
      this.eat();
      if (!this.indentMode) this.match("punc", "(");
      const test = this.parseExpr();
      if (!this.indentMode) this.match("punc", ")");
      if (this.indentMode) this.expect("punc", ":", "This while header needs a colon.", "Write while condition: and indent the body.");
      else this.match("punc", ":");
      return { type: "while", test, body: this.parseBlock(), line: token.line };
    }
    if (token.kind === "kw" && token.value === "for") {
      this.eat();
      if (!this.indentMode) this.match("punc", "(");
      const nameTok = this.expect("id", undefined, "for needs a loop variable.", "Write a name after for, such as i or star.");
      if (this.match("kw", "in") || this.match("kw", "of")) {
        if (this.peek().kind === "kw" && this.peek().value === "range") {
          this.eat();
          this.expect("punc", "(", "range needs parentheses.", "Write range(5) or range(1, 5).");
          const first = this.parseExpr();
          let start: Expr = { type: "literal", value: 0, line: token.line };
          let end = first;
          if (this.match("punc", ",")) {
            start = first;
            end = this.parseExpr();
          }
          this.expect("punc", ")", "range is missing ).", "Close range with ).");
          if (!this.indentMode) this.match("punc", ")");
          if (this.indentMode) this.expect("punc", ":", "This for header needs a colon.", "Python for loops end with a colon, then an indented body. Add : after range(...).");
          else this.match("punc", ":");
          return { type: "forRange", name: nameTok.value, start, end, body: this.parseBlock(), line: token.line };
        }
        const iterable = this.parseExpr();
        if (!this.indentMode) this.match("punc", ")");
        if (this.indentMode) this.expect("punc", ":", "This for header needs a colon.", "End the for header with : and indent the body.");
        else this.match("punc", ":");
        return { type: "forEach", name: nameTok.value, iterable, body: this.parseBlock(), line: token.line };
      }
      this.expect("op", "=", "C-style for loops use name = start.", "Write for (i = 0; i < 5; i = i + 1).");
      const start = this.parseExpr();
      this.expect("punc", ";", "for header needs semicolons.", "Separate the start, test, and step with ;");
      const test = this.parseExpr();
      this.expect("punc", ";", "for header needs a second semicolon.", "The step comes after the second ;");
      this.expect("id", nameTok.value, "The loop step must update the same variable.", "Increase the same name you started with, such as i = i + 1.");
      this.expect("op", "=", "The loop step must assign a new value.", "Write i = i + 1.");
      const stepExpr = this.parseExpr();
      if (!this.indentMode) this.match("punc", ")");
      this.match("punc", ":");
      const body = this.parseBlock();
      body.push({ type: "assign", name: nameTok.value, expr: stepExpr, line: token.line });
      return {
        type: "block",
        line: token.line,
        body: [
          { type: "assign", name: nameTok.value, expr: start, line: token.line },
          { type: "while", test, body, line: token.line },
        ],
      };
    }
    if (token.kind === "kw" && (token.value === "def" || token.value === "function" || token.value === "func")) {
      this.eat();
      const nameTok = this.expect("id", undefined, "A function needs a name.", "Write def greet(): or function greet().");
      this.expect("punc", "(", "Function names are followed by (.", "Add () after the function name.");
      const params: string[] = [];
      if (!this.match("punc", ")")) {
        params.push(this.expect("id", undefined, "Each parameter must be a name.", "Use simple names inside the parentheses.").value);
        while (this.match("punc", ",")) params.push(this.expect("id", undefined, "Each parameter must be a name.", "Use simple names inside the parentheses.").value);
        this.expect("punc", ")", "Function header is missing ).", "Close the parameter list with ).");
      }
      if (this.indentMode) this.expect("punc", ":", "This function header needs a colon.", "Write def name(): and indent the body.");
      else this.match("punc", ":");
      return { type: "func", name: nameTok.value, params, body: this.parseBlock(), line: token.line };
    }
    if (token.kind === "kw" && token.value === "return") {
      this.eat();
      const expr = this.peek().kind === "nl" || this.peek().kind === "punc" && this.peek().value === ";" || this.peek().kind === "eof" || this.peek().kind === "dedent" || this.peek().value === "}"
        ? null
        : this.parseExpr();
      this.match("punc", ";");
      return { type: "return", expr, line: token.line };
    }
    if (token.kind === "punc" && token.value === "{") {
      return { type: "block", body: this.parseBlock(), line: token.line };
    }
    if ((token.kind === "id" || token.kind === "kw") && this.peek(1).kind === "op" && this.peek(1).value === "=") {
      const name = this.eat().value;
      this.eat();
      const expr = this.parseExpr();
      this.match("punc", ";");
      return { type: "assign", name, expr, line: token.line };
    }
    const expr = this.parseExpr();
    this.match("punc", ";");
    return { type: "expr", expr, line: token.line };
  }
  parseExpr(): Expr {
    return this.parseOr();
  }
  parseOr(): Expr {
    let left = this.parseAnd();
    while ((this.peek().kind === "kw" && this.peek().value === "or") || (this.peek().kind === "op" && this.peek().value === "||")) {
      const op = this.eat();
      left = { type: "binary", op: "or", left, right: this.parseAnd(), line: op.line };
    }
    return left;
  }
  parseAnd(): Expr {
    let left = this.parseNot();
    while ((this.peek().kind === "kw" && this.peek().value === "and") || (this.peek().kind === "op" && this.peek().value === "&&")) {
      const op = this.eat();
      left = { type: "binary", op: "and", left, right: this.parseNot(), line: op.line };
    }
    return left;
  }
  parseNot(): Expr {
    if ((this.peek().kind === "kw" && this.peek().value === "not") || (this.peek().kind === "op" && this.peek().value === "!")) {
      const op = this.eat();
      return { type: "unary", op: "not", expr: this.parseNot(), line: op.line };
    }
    return this.parseCompare();
  }
  parseCompare(): Expr {
    let left = this.parseAdd();
    while (this.peek().kind === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(this.peek().value)) {
      const op = this.eat();
      left = { type: "binary", op: op.value, left, right: this.parseAdd(), line: op.line };
    }
    return left;
  }
  parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek().kind === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.eat();
      left = { type: "binary", op: op.value, left, right: this.parseMul(), line: op.line };
    }
    return left;
  }
  parseMul(): Expr {
    let left = this.parseUnary();
    while (this.peek().kind === "op" && (this.peek().value === "*" || this.peek().value === "/" || this.peek().value === "%")) {
      const op = this.eat();
      left = { type: "binary", op: op.value, left, right: this.parseUnary(), line: op.line };
    }
    return left;
  }
  parseUnary(): Expr {
    if (this.peek().kind === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.eat();
      return { type: "unary", op: op.value, expr: this.parseUnary(), line: op.line };
    }
    return this.parsePostfix();
  }
  parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match("punc", "(")) {
        if (expr.type !== "name") {
          throw new LabError(this.peek().line, "Only named functions can be called.", "Call a function by its name, such as greet().");
        }
        const args: Expr[] = [];
        if (!this.match("punc", ")")) {
          args.push(this.parseExpr());
          while (this.match("punc", ",")) args.push(this.parseExpr());
          this.expect("punc", ")", "This call is missing ).", "Close the argument list with ).");
        }
        expr = { type: "call", callee: expr.name, args, line: expr.line };
        continue;
      }
      if (this.match("punc", "[")) {
        const index = this.parseExpr();
        this.expect("punc", "]", "This index is missing ].", "Close the index with ].");
        expr = { type: "index", target: expr, index, line: expr.line };
        continue;
      }
      break;
    }
    return expr;
  }
  parsePrimary(): Expr {
    const token = this.peek();
    if (token.kind === "num") {
      this.eat();
      return { type: "literal", value: Number(token.value), line: token.line };
    }
    if (token.kind === "str") {
      this.eat();
      return { type: "literal", value: token.value, line: token.line };
    }
    if (token.kind === "kw" && (token.value === "True" || token.value === "true")) {
      this.eat();
      return { type: "literal", value: true, line: token.line };
    }
    if (token.kind === "kw" && (token.value === "False" || token.value === "false")) {
      this.eat();
      return { type: "literal", value: false, line: token.line };
    }
    if (token.kind === "kw" && (token.value === "None" || token.value === "null")) {
      this.eat();
      return { type: "literal", value: null, line: token.line };
    }
    if (token.kind === "id" || token.kind === "kw") {
      this.eat();
      return { type: "name", name: token.value, line: token.line };
    }
    if (this.match("punc", "(")) {
      const expr = this.parseExpr();
      this.expect("punc", ")", "Missing closing ).", "Every ( needs a matching ).");
      return expr;
    }
    if (this.match("punc", "[")) {
      const items: Expr[] = [];
      if (!this.match("punc", "]")) {
        items.push(this.parseExpr());
        while (this.match("punc", ",")) items.push(this.parseExpr());
        this.expect("punc", "]", "This list is missing ].", "Close the list with ].");
      }
      return { type: "list", items, line: token.line };
    }
    throw new LabError(token.line, "The runner expected a value here.", "This line is incomplete. Add a number, string, name, or expression.");
  }
}

function stringify(value: Value): string {
  // Repeated references in nested lists can expand far beyond their source size.
  let text = "";
  function visit(v: Value, depth: number) {
    if (depth > MAX_DEPTH) throw new LabError(1, "List is too deep.", "Use fewer nested lists.");
    if (Array.isArray(v)) {
      text += "[";
      v.forEach((item,i) => { if (i) text += ", "; visit(item, depth + 1); });
      text += "]";
    } else text += v === null ? "None" : v === true ? "True" : v === false ? "False" : String(v);
    if (text.length > MAX_OUTPUT) throw new LabError(1, "Value is too long.", "Use shorter text or lists.");
  }
  visit(value, 0);
  return text;
}

function truthy(value: Value) {
  if (value === null || value === false) return false;
  if (value === 0 || value === "") return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

class ReturnSignal {
  value: Value;
  constructor(value: Value) {
    this.value = value;
  }
}

class Interpreter {
  scopes: Map<string, Value>[] = [new Map()];
  functions = new Map<string, { params: string[]; body: Stmt[] }>();
  output: string[] = [];
  steps = 0;
  depth = 0;
  outputSize = 0;
  slice = 0;
  tick(line: number) {
    this.steps += 1;
    if (this.steps > MAX_STEPS) {
      throw new LabError(line, "The program ran too long.", "A loop may never be stopping. Check the condition and make sure the loop variable changes.");
    }
  }
  lookup(name: string, line: number): Value {
    if (BANNED.has(name)) {
      throw new LabError(line, `${name} is blocked in this studio.`, "Night Studio runs a safe teaching sandbox. Use print, variables, loops, and functions instead of system calls.");
    }
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (this.scopes[i].has(name)) return this.scopes[i].get(name) as Value;
    }
    throw new LabError(line, `"${name}" is not defined yet.`, `The name ${name} is used before it is given a value. Check spelling, then assign it before this line.`);
  }
  assign(name: string, value: Value) {
    if (BANNED.has(name)) {
      throw new LabError(1, `${name} is blocked in this studio.`, "That name is reserved for unsafe system access.");
    }
    this.scopes[this.scopes.length - 1].set(name, value);
  }
  evalExpr(expr: Expr): Value {
    this.tick(expr.line);
    if (++this.depth > MAX_DEPTH) throw new LabError(expr.line, "Expression too deep.", "Simplify nested calls.");
    try {
      const value = this.evaluate(expr);
      if (typeof value === "string" && value.length > MAX_OUTPUT) throw new LabError(expr.line,"Text too long.","Use shorter text.");
      if (typeof value === "number" && !Number.isFinite(value)) throw new LabError(expr.line,"Number too large.","Use smaller values.");
      return value;
    } finally { this.depth--; }
  }
  private evaluate(expr: Expr): Value {
    switch (expr.type) {
      case "literal":
        return expr.value;
      case "name":
        return this.lookup(expr.name, expr.line);
      case "list":
        return expr.items.map((item) => this.evalExpr(item));
      case "unary": {
        const value = this.evalExpr(expr.expr);
        if (expr.op === "not") return !truthy(value);
        if (typeof value !== "number") throw new LabError(expr.line, "Unary + or - needs a number.", "Put a number after the sign.");
        return expr.op === "-" ? -value : value;
      }
      case "binary": {
        const left = this.evalExpr(expr.left);
        if (expr.op === "or") return truthy(left) ? left : this.evalExpr(expr.right);
        if (expr.op === "and") return truthy(left) ? this.evalExpr(expr.right) : left;
        const right = this.evalExpr(expr.right);
        switch (expr.op) {
          case "+":
            if (typeof left === "string" || typeof right === "string") return stringify(left) + stringify(right);
            if (typeof left === "number" && typeof right === "number") return left + right;
            throw new LabError(expr.line, "These values cannot be added.", "Use + with two numbers, or join text with text.");
          case "-":
          case "*":
          case "/":
          case "%": {
            if (typeof left !== "number" || typeof right !== "number") {
              throw new LabError(expr.line, `Operator ${expr.op} needs two numbers.`, "Check that both sides of the operator are numbers, not text.");
            }
            if ((expr.op === "/" || expr.op === "%") && right === 0) {
              throw new LabError(expr.line, "Division by zero.", "A number cannot be divided by 0. Guard the divisor before this line.");
            }
            if (expr.op === "-") return left - right;
            if (expr.op === "*") return left * right;
            if (expr.op === "/") return left / right;
            return left % right;
          }
          case "==": return left === right;
          case "!=": return left !== right;
          case "<":
          case ">":
          case "<=":
          case ">=": {
            if (typeof left !== typeof right || (typeof left !== "number" && typeof left !== "string")) {
              throw new LabError(expr.line, "These values cannot be compared.", "Compare two numbers or two strings.");
            }
            if (expr.op === "<") return left < right;
            if (expr.op === ">") return left > right;
            if (expr.op === "<=") return left <= right;
            return left >= right;
          }
        }
        throw new LabError(expr.line, "Unknown operator.", "Use a supported operator.");
      }
      case "index": {
        const target = this.evalExpr(expr.target);
        const index = this.evalExpr(expr.index);
        if (!Array.isArray(target) && typeof target !== "string") {
          throw new LabError(expr.line, "Only lists and strings can be indexed.", "Create a list first, then read items with [0], [1], and so on.");
        }
        if (typeof index !== "number" || !Number.isInteger(index)) {
          throw new LabError(expr.line, "An index must be a whole number.", "Use 0 for the first item, 1 for the second.");
        }
        if (index < 0 || index >= target.length) {
          throw new LabError(expr.line, "That index is outside the list.", `This collection has ${target.length} items, numbered 0 through ${Math.max(0, target.length - 1)}.`);
        }
        return target[index] as Value;
      }
      case "call": {
        if (BANNED.has(expr.callee)) {
          throw new LabError(expr.line, `${expr.callee} is blocked in this studio.`, "Night Studio runs a safe teaching sandbox without eval, Function, or system calls.");
        }
        if (expr.callee === "len" || expr.callee === "length") {
          const value = this.evalExpr(expr.args[0]);
          if (typeof value === "string" || Array.isArray(value)) return value.length;
          throw new LabError(expr.line, "len needs a string or list.", "Pass a string or a list to len().");
        }
        if (expr.callee === "str" || expr.callee === "String") return stringify(this.evalExpr(expr.args[0]));
        if (expr.callee === "int" || expr.callee === "Number") {
          const input = this.evalExpr(expr.args[0]);
          if (Array.isArray(input)) throw new LabError(expr.line,"Expected a number.","Choose one list item.");
          const value = Number(input);
          if (!Number.isFinite(value)) throw new LabError(expr.line, "That value cannot become a number.", "int() needs numeric text or a number.");
          return Math.trunc(value);
        }
        if (expr.callee === "range") {
          if (expr.args.length < 1 || expr.args.length > 2) throw new LabError(expr.line, "Check range arguments.", "Use range(end) or range(start, end).");
          const nums = expr.args.map((arg) => this.evalExpr(arg));
          if (nums.some((n) => typeof n !== "number")) throw new LabError(expr.line, "range needs numbers.", "Write range(5) or range(1, 4).");
          const start = nums.length === 1 ? 0 : (nums[0] as number);
          const end = (nums.length === 1 ? nums[0] : nums[1]) as number;
          const length = rangeSize(start, end, expr.line);
          const items: Value[] = [];
          for (let i = 0; i < length; i++) { this.tick(expr.line); items.push(start+i); }
          return items;
        }
        const fn = this.functions.get(expr.callee);
        if (!fn) throw new LabError(expr.line, `Function "${expr.callee}" is not defined.`, "Define the function before calling it, and check the spelling.");
        if (expr.args.length !== fn.params.length) {
          throw new LabError(expr.line, `${expr.callee} expected ${fn.params.length} argument(s).`, "Count the values inside the call. They must match the function definition.");
        }
        const local = new Map<string, Value>();
        fn.params.forEach((param, index) => local.set(param, this.evalExpr(expr.args[index])));
        this.scopes.push(local);
        try {
          for (const _ of this.execBlock(fn.body)) { /* calls share the same step budget */ }
        } catch (signal) {
          this.scopes.pop();
          if (signal instanceof ReturnSignal) return signal.value;
          throw signal;
        }
        this.scopes.pop();
        return null;
      }
    }
  }
  *execBlock(body: Stmt[]): Generator<void> {
    for (const stmt of body) {
      if (this.steps - this.slice >= 128) { this.slice = this.steps; yield; }
      yield* this.exec(stmt);
    }
  }
  *exec(stmt: Stmt): Generator<void> {
    this.tick(stmt.line);
    switch (stmt.type) {
      case "print": {
        const text = stmt.args.map(arg => {
          const item = stringify(this.evalExpr(arg));
          this.outputSize += item.length + 1;
          if (this.outputSize > MAX_OUTPUT + 1) throw new LabError(stmt.line, "Output too long.", "Print fewer items.");
          return item;
        }).join(" ");
        this.output.push(text);
        if (this.output.join("\n").length > MAX_OUTPUT) {
          throw new LabError(stmt.line, "Output is too long.", "Print fewer lines while you debug.");
        }
        return;
      }
      case "assign":
        this.assign(stmt.name, this.evalExpr(stmt.expr));
        return;
      case "expr":
        this.evalExpr(stmt.expr);
        return;
      case "if":
        for (const clause of stmt.clauses) {
          if (clause.test == null || truthy(this.evalExpr(clause.test))) {
            yield* this.execBlock(clause.body);
            return;
          }
        }
        return;
      case "while": {
        let guard = 0;
        while (truthy(this.evalExpr(stmt.test))) {
          yield* this.execBlock(stmt.body);
          guard += 1;
          if (guard > MAX_STEPS) {
            throw new LabError(stmt.line, "This while loop never stopped.", "Make sure something inside the loop changes the condition.");
          }
        }
        return;
      }
      case "forRange": {
        const start = this.evalExpr(stmt.start);
        const end = this.evalExpr(stmt.end);
        if (typeof start !== "number" || typeof end !== "number") {
          throw new LabError(stmt.line, "range needs numbers.", "Use whole numbers in range().");
        }
        rangeSize(start, end, stmt.line);
        for (let n = start; n < end; n++) {
          this.tick(stmt.line);
          this.assign(stmt.name, n);
          yield* this.execBlock(stmt.body);
        }
        return;
      }
      case "forEach": {
        const iterable = this.evalExpr(stmt.iterable);
        if (!Array.isArray(iterable) && typeof iterable !== "string") {
          throw new LabError(stmt.line, "for-in needs a list or string.", "Loop over a list such as [1, 2, 3].");
        }
        for (const item of iterable) {
          this.tick(stmt.line);
          this.assign(stmt.name, item as Value);
          yield* this.execBlock(stmt.body);
        }
        return;
      }
      case "func":
        this.functions.set(stmt.name, { params: stmt.params, body: stmt.body });
        return;
      case "return":
        throw new ReturnSignal(stmt.expr ? this.evalExpr(stmt.expr) : null);
      case "block":
        yield* this.execBlock(stmt.body);
        return;
    }
  }
}

function* runImperative(language: CodingLanguage, source: string): Generator<void, RunResult> {
  try {
    const indentMode = language === "python" || language === "ruby";
    const prepared = preprocess(source, language);
    const tokens = tokenize(prepared, indentMode);
    if (tokens.length > 1024) throw new LabError(1,"Too many tokens.","Split this example into smaller ones.");
    let depth = 0;
    for (const t of tokens) {
      if (t.kind === "indent" || (t.kind === "punc" && "([{".includes(t.value))) depth++;
      if (t.kind === "dedent" || (t.kind === "punc" && ")]}".includes(t.value))) depth--;
      if (depth > MAX_DEPTH || depth < 0) throw new LabError(t.line,"Check nesting.","Simplify the blocks and check brackets.");
    }
    const program = new Parser(tokens, indentMode).parseProgram();
    const interpreter = new Interpreter();
    let output: string;
    if (program.length === 1 && program[0].type === "expr") {
      const result = interpreter.evalExpr(program[0].expr);
      output = interpreter.output.length ? interpreter.output.join("\n") : stringify(result);
    } else {
      yield* interpreter.execBlock(program);
      output = interpreter.output.join("\n");
    }
    return { ok: true, language, output, steps: interpreter.steps };
  } catch (error) {
    if (error instanceof LabError) {
      return {
        ok: false,
        language,
        output: "",
        steps: 0,
        error: { line: error.line, message: error.message, explanation: error.explanation },
      };
    }
    const message = error instanceof Error ? error.message : "The program could not run.";
    return {
      ok: false,
      language,
      output: "",
      steps: 0,
      error: { line: 1, message, explanation: "Read the last error, change one thing, and run again." },
    };
  }
}

type HtmlNode = { tag: string; attrs: Record<string, string>; children: Array<HtmlNode | string>; line: number };

function parseHtml(source: string): HtmlNode {
  const text = stripHtmlComments(normalizeNewlines(source));
  const root: HtmlNode = { tag: "root", attrs: {}, children: [], line: 1 };
  const stack = [root];
  const tokenRe = /<\/?([A-Za-z][\w-]*)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  let line = 1;
  let lastIndex = 0;
  while ((match = tokenRe.exec(text))) {
    line += text.slice(lastIndex, match.index).split("\n").length - 1;
    lastIndex = match.index;
    if (match[3] != null) {
      const content = match[3].replace(/\s+/g, " ").trim();
      if (content) stack[stack.length - 1].children.push(content);
      continue;
    }
    if (stack.length > MAX_DEPTH) throw new LabError(line,"HTML is too deep.","Use fewer layers.");
    const tag = match[1].toLowerCase();
    const closing = match[0].startsWith("</");
    if (closing) {
      if (stack.length === 1 || stack[stack.length - 1].tag !== tag) {
        throw new LabError(line, `Unexpected closing tag </${tag}>.`, `This closing tag does not match the open <${stack[stack.length - 1].tag}> element. Close tags in reverse order.`);
      }
      stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    const attrRe = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let attr: RegExpExecArray | null;
    while ((attr = attrRe.exec(match[2] ?? ""))) attrs[attr[1]] = attr[3] ?? attr[4] ?? "";
    const node: HtmlNode = { tag, attrs, children: [], line };
    stack[stack.length - 1].children.push(node);
    const voidTags = new Set(["br", "hr", "img", "meta", "input", "link"]);
    if (!voidTags.has(tag) && !match[0].endsWith("/>")) stack.push(node);
  }
  if (stack.length !== 1) {
    const open = stack[stack.length - 1];
    throw new LabError(open.line, `The <${open.tag}> tag is never closed.`, `Add </${open.tag}> after its content.`);
  }
  return root;
}

function htmlText(node: HtmlNode | string): string {
  if (typeof node === "string") return node;
  return node.children.map(htmlText).join(" ").replace(/\s+/g, " ").trim();
}

function renderHtml(node: HtmlNode | string, depth = 0): string[] {
  if (typeof node === "string") return [`${"  ".repeat(depth)}${node}`];
  if (node.tag === "root") {
    const lines: string[] = [];
    for (const child of node.children) lines.push(...renderHtml(child, depth));
    return lines;
  }
  const label = node.tag === "h1" || node.tag === "h2" || node.tag === "h3"
    ? `Heading ${node.tag.slice(1)}`
    : node.tag === "p"
      ? "Paragraph"
      : node.tag === "li"
        ? "Item"
        : node.tag.toUpperCase();
  const own = htmlText({ ...node, children: node.children.filter((child) => typeof child === "string") });
  const lines = [`${"  ".repeat(depth)}${label}${own ? ": " + own : ""}`];
  for (const child of node.children) {
    if (typeof child !== "string") lines.push(...renderHtml(child, depth + 1));
  }
  return lines;
}

function runHtml(source: string): RunResult {
  try {
    const tree = parseHtml(source);
    const preview = renderHtml(tree).join("\n");
    return { ok: true, language: "html", output: preview, preview, steps: 1 };
  } catch (error) {
    const lab = error instanceof LabError ? error : new LabError(1, "HTML could not be read.", "Check that every tag is closed.");
    return { ok: false, language: "html", output: "", steps: 0, error: { line: lab.line, message: lab.message, explanation: lab.explanation } };
  }
}

function runCss(source: string): RunResult {
  const text = stripComments(normalizeNewlines(source), "css");
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  const lines: string[] = [];
  let match: RegExpExecArray | null;
  let found = false;
  while ((match = ruleRe.exec(text))) {
    found = true;
    const selector = match[1].trim();
    const body = match[2];
    const decls = body.split(";").map((part) => part.trim()).filter(Boolean);
    if (!selector) {
      return { ok: false, language: "css", output: "", steps: 0, error: { line: 1, message: "A CSS rule is missing its selector.", explanation: "Start the rule with the element you want to style, such as h1 or p." } };
    }
    lines.push(`${selector} {`);
    for (const decl of decls) {
      const colon = decl.indexOf(":");
      if (colon < 0) {
        const at = text.indexOf(decl);
        const line = text.slice(0, Math.max(0, at)).split("\n").length;
        return { ok: false, language: "css", output: "", steps: 0, error: { line, message: `Declaration "${decl}" is missing a colon.`, explanation: "Each CSS declaration is property: value;  — for example color: gold;" } };
      }
      const prop = decl.slice(0, colon).trim();
      const value = decl.slice(colon + 1).trim();
      if (!prop || !value) {
        const at = text.indexOf(decl);
        const line = text.slice(0, Math.max(0, at)).split("\n").length;
        return { ok: false, language: "css", output: "", steps: 0, error: { line, message: "A CSS property or value is empty.", explanation: "Write both the property name and the value, then end with ;" } };
      }
      lines.push(`  ${prop}: ${value};`);
    }
    lines.push("}");
  }
  if (!found) {
    return { ok: false, language: "css", output: "", steps: 0, error: { line: 1, message: "No CSS rule was found.", explanation: "A rule looks like selector { property: value; }. Add braces around the declarations." } };
  }
  const output = lines.join("\n");
  return { ok: true, language: "css", output, preview: output, steps: 1 };
}

export const SQL_TABLES = {
  moons: [
    { name: "Io", planet: "Jupiter", radius_km: 1822 },
    { name: "Europa", planet: "Jupiter", radius_km: 1561 },
    { name: "Titan", planet: "Saturn", radius_km: 2575 },
    { name: "Luna", planet: "Earth", radius_km: 1737 },
    { name: "Ganymede", planet: "Jupiter", radius_km: 2634 },
  ],
  organelles: [
    { name: "Nucleus", job: "stores DNA", cell: "eukaryote" },
    { name: "Mitochondria", job: "releases energy", cell: "eukaryote" },
    { name: "Ribosome", job: "builds proteins", cell: "both" },
  ],
} as const;

function runSql(source: string): RunResult {
  const text = stripComments(normalizeNewlines(source), "sql").replace(/;+\s*$/, "").trim();
  const lineCount = (index: number) => text.slice(0, index).split("\n").length;
  const match = text.match(/^select\s+(.+?)\s+from\s+([A-Za-z_][\w]*)(?:\s+where\s+(.+?))?(?:\s+order\s+by\s+([A-Za-z_][\w]*)(?:\s+(asc|desc))?)?$/i);
  if (!match) {
    return {
      ok: false,
      language: "sql",
      output: "",
      steps: 0,
      error: {
        line: 1,
        message: "This SQL statement is not a supported SELECT.",
        explanation: "Use SELECT columns FROM table, optional WHERE column = value, and optional ORDER BY column.",
      },
    };
  }
  const tableName = match[2].toLowerCase() as keyof typeof SQL_TABLES;
  const table = SQL_TABLES[tableName];
  if (!Array.isArray(table)) {
    return { ok: false, language: "sql", output: "", steps: 0, error: { line: lineCount(text.toLowerCase().indexOf("from")), message: `Unknown table "${match[2]}".`, explanation: "This lab includes the moons and organelles tables. Check the table name." } };
  }
  let rows = table.map((row) => ({ ...row })) as Array<Record<string, string | number>>;
  if (match[3]) {
    const where = match[3].match(/^([A-Za-z_][\w]*)\s*(<=|>=|!=|<>|=|<|>)\s*(.+)$/);
    if (!where) {
      return { ok: false, language: "sql", output: "", steps: 0, error: { line: lineCount(text.toLowerCase().indexOf("where")), message: "WHERE needs column operator value.", explanation: "Example: WHERE planet = 'Jupiter'" } };
    }
    const column = where[1];
    const op = where[2];
    let raw = where[3].trim();
    const quoted = raw.match(/^'(.*)'$/) || raw.match(/^"(.*)"$/);
    const value: string | number = quoted ? quoted[1] : Number.isFinite(Number(raw)) ? Number(raw) : raw;
    if (!Object.prototype.hasOwnProperty.call(rows[0], column)) {
      return { ok: false, language: "sql", output: "", steps: 0, error: { line: lineCount(text.toLowerCase().indexOf("where")), message: `Unknown column "${column}".`, explanation: "Use a column that exists on this table." } };
    }
    rows = rows.filter((row) => {
      const left = row[column];
      switch (op) {
        case "=": return left == value;
        case "!=":
        case "<>": return left != value;
        case "<": return left < value;
        case ">": return left > value;
        case "<=": return left <= value;
        case ">=": return left >= value;
        default: return false;
      }
    });
  }
  if (match[4]) {
    const column = match[4];
    if (!Object.prototype.hasOwnProperty.call((table[0] as object), column)) {
      return { ok: false, language: "sql", output: "", steps: 0, error: { line: lineCount(text.toLowerCase().indexOf("order")), message: `Unknown ORDER BY column "${column}".`, explanation: "Order by a real column name." } };
    }
    const dir = (match[5] || "asc").toLowerCase() === "desc" ? -1 : 1;
    rows.sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * dir);
  }
  const columns = match[1].trim() === "*" ? Object.keys(table[0]) : match[1].split(",").map((part) => part.trim());
  for (const column of columns) {
    if (!Object.prototype.hasOwnProperty.call(table[0], column)) {
      return { ok: false, language: "sql", output: "", steps: 0, error: { line: 1, message: `Unknown column "${column}".`, explanation: "Select * or a real column name from the table." } };
    }
  }
  const header = columns.join(" | ");
  const body = rows.map((row) => columns.map((column) => String(row[column])).join(" | "));
  const output = [header, ...body].join("\n");
  return { ok: true, language: "sql", output, steps: 1 };
}

function* execute(language: CodingLanguage, source: string): Generator<void,RunResult> {
  if (!CODING_LANGUAGES.includes(language)) {
    return { ok: false, language, output: "", steps: 0, error: { line: 1, message: "Unknown language.", explanation: "Pick one of the nine studio languages." } };
  }
  try {
    if (source.length > MAX_SOURCE || source.split("\n").some(line => line.length > 512))
      throw new LabError(1,"Example too large.","Use up to 4,096 characters and 512 per line.");
    const result = language === "html" ? runHtml(source) : language === "css" ? runCss(source)
      : language === "sql" ? runSql(source) : yield* runImperative(language,source);
    if (result.output.length > MAX_OUTPUT) throw new LabError(1,"Output too long.","Show fewer results.");
    return result;
  } catch (error) {
    const issue = error instanceof LabError ? error : new LabError(1, "Could not run this example.", "Check the supported syntax.");
    return {ok:false,language, output:"",steps:0,error:{line:issue.line,message:issue.message,explanation:issue.explanation}};
  }
}

export function runCode(language: CodingLanguage, source: string): RunResult {
  const job = execute(language,source);
  let item = job.next();
  while (!item.done) item = job.next();
  return item.value;
}

// Cooperatively yield between batches of statements. No native execution,
// network, filesystem or access to the host environment is exposed to lessons.
export async function runPractice(language: CodingLanguage, source: string, cancelled: () => boolean) {
  const job = execute(language,source);
  do {
    await new Promise<void>(resolve => setTimeout(resolve,0));
    if (cancelled()) return null;
    const item = job.next();
    if (item.done) return item.value;
  } while (true);
}

const KEYWORD_COLORS: Record<CodingLanguage, string[]> = {
  python: ["def", "return", "if", "elif", "else", "for", "while", "in", "and", "or", "not", "print", "True", "False", "None", "range"],
  javascript: ["function", "return", "if", "else", "for", "while", "let", "const", "var", "console", "log", "true", "false", "null"],
  typescript: ["function", "return", "if", "else", "for", "while", "let", "const", "var", "console", "log", "true", "false", "null", "string", "number"],
  html: ["h1", "h2", "p", "ul", "li", "div", "span", "html", "body"],
  css: ["color", "font-size", "background", "margin", "padding"],
  ruby: ["def", "end", "if", "else", "elsif", "puts", "print", "true", "false", "nil", "do"],
  cpp: ["int", "return", "if", "else", "for", "while", "cout", "endl", "using", "namespace", "include", "main"],
  swift: ["func", "return", "if", "else", "for", "while", "let", "var", "print", "true", "false"],
  sql: ["SELECT", "FROM", "WHERE", "ORDER", "BY", "AND", "ASC", "DESC", "select", "from", "where", "order", "by"],
};

export function highlightLine(line: string, language: CodingLanguage): HighlightSpan[] {
  const keywords = new Set(KEYWORD_COLORS[language]);
  const spans: HighlightSpan[] = [];
  const re = language === "html"
    ? /(<!--.*?-->)|(<\/?[A-Za-z][\w-]*)|("[^"]*"|'[^']*')|(\d+(?:\.\d+)?)|(\s+)|(.)/g
    : /(#.*$|\/\/.*$|--.*$)|("[^"]*"|'[^']*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][\w]*\b)|(\s+)|(.)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    if (language === "html") {
      if (match[1]) spans.push({ text: match[1], kind: "comment" });
      else if (match[2]) spans.push({ text: match[2], kind: "keyword" });
      else if (match[3]) spans.push({ text: match[3], kind: "string" });
      else if (match[4]) spans.push({ text: match[4], kind: "number" });
      else spans.push({ text: match[5] || match[6], kind: match[5] ? "plain" : "punct" });
      continue;
    }
    if (match[1]) spans.push({ text: match[1], kind: "comment" });
    else if (match[2]) spans.push({ text: match[2], kind: "string" });
    else if (match[3]) spans.push({ text: match[3], kind: "number" });
    else if (match[4]) spans.push({ text: match[4], kind: keywords.has(match[4]) ? "keyword" : "plain" });
    else spans.push({ text: match[5] || match[6], kind: match[5] ? "plain" : "punct" });
  }
  return spans.length ? spans : [{ text: line, kind: "plain" }];
}

export function highlightSource(source: string, language: CodingLanguage) {
  return normalizeNewlines(source).split("\n").map((line, index) => ({
    line: index + 1,
    spans: highlightLine(line, language),
  }));
}

function challenge(
  partial: Omit<CodingChallenge, "points"> & { points?: number },
): CodingChallenge {
  return { points: partial.track === "debug" ? 16 : 12, ...partial };
}

export const CODING_CHALLENGES: CodingChallenge[] = [
  challenge({
    id: "py-print",
    language: "python",
    track: "guided",
    title: "Say it out loud",
    prompt: "Print the word Nova on its own line. print() sends text to the console.",
    starter: 'print("Night")',
    expectedOutput: "Nova",
    hint: "Replace Night with Nova, and keep the quotes.",
    lesson: "print shows a value. Quotes make a string. The console is how you check what the program actually did.",
  }),
  challenge({
    id: "py-math",
    language: "python",
    track: "guided",
    title: "Let the computer add",
    prompt: "Print the sum of 7 and 5. Do not type 12 yourself.",
    starter: "print(7 + 5)",
    expectedOutput: "12",
    hint: "print(7 + 5) asks Python to add, then show the result.",
    lesson: "An expression is work the computer does. print shows the answer after the work is done.",
  }),
  challenge({
    id: "py-bug-colon",
    language: "python",
    track: "debug",
    title: "The missing colon",
    prompt: "This loop should print 0 then 1. Fix the bug and run again.",
    starter: "for i in range(2)\n    print(i)",
    expectedOutput: "0\n1",
    hint: "Python block headers end with a colon.",
    lesson: "Read the error to the end. A missing colon is one change. Then run again.",
    bugLine: 1,
    bugHint: "Line 1 opens a for loop but never ends with a colon, so Python cannot start the indented body.",
  }),
  challenge({
    id: "js-log",
    language: "javascript",
    track: "guided",
    title: "console.log is print",
    prompt: "Use console.log to print Night Studio.",
    starter: 'console.log("Night");',
    expectedOutput: "Night Studio",
    hint: "Change the string, keep console.log and the semicolon.",
    lesson: "JavaScript prints with console.log. The studio runner understands that call without using eval.",
  }),
  challenge({
    id: "js-bug-off-by-one",
    language: "javascript",
    track: "debug",
    title: "Off-by-one lanterns",
    prompt: "Print 1, 2, 3 on separate lines. The loop currently stops too early.",
    starter: "for (i = 1; i < 3; i = i + 1) {\n  console.log(i);\n}",
    expectedOutput: "1\n2\n3",
    hint: "i < 3 never lets i become 3. Try i <= 3 or i < 4.",
    lesson: "A loop bound is a claim about the last value. Check whether the last lantern is included.",
    bugLine: 1,
    bugHint: "Line 1 uses i < 3, so the loop prints 1 and 2 and never reaches 3.",
  }),
  challenge({
    id: "ts-typed",
    language: "typescript",
    track: "guided",
    title: "A named value",
    prompt: "Create studio = \"Gold\" and print it. Types may stay; the runner focuses on the value.",
    starter: 'const studio: string = "Night";\nconsole.log(studio);',
    expectedOutput: "Gold",
    hint: "Change Night to Gold.",
    lesson: "A name lets you reuse a value. TypeScript adds a type so future you knows what the name holds.",
  }),
  challenge({
    id: "html-heading",
    language: "html",
    track: "guided",
    title: "A heading and a sentence",
    prompt: "Make an h1 that says Astronomy and a paragraph that says Look up.",
    starter: "<h1>Night Studio</h1>\n<p>Look up.</p>",
    expectedOutput: "Heading 1: Astronomy\nParagraph: Look up.",
    hint: "Keep the tags. Change the words inside them.",
    lesson: "HTML tags name the job of the text. h1 is the title. p is a paragraph.",
  }),
  challenge({
    id: "html-bug-close",
    language: "html",
    track: "debug",
    title: "Close the paragraph",
    prompt: "The preview fails because a tag stays open. Fix it so the paragraph reads Stay curious.",
    starter: "<h1>Lab</h1>\n<p>Stay curious.",
    expectedOutput: "Heading 1: Lab\nParagraph: Stay curious.",
    hint: "Add </p> after the sentence.",
    lesson: "Most HTML elements open and close. The closing tag is how the browser knows the paragraph ended.",
    bugLine: 2,
    bugHint: "Line 2 opens <p> and never closes it, so the runner cannot finish the tree.",
  }),
  challenge({
    id: "css-color",
    language: "css",
    track: "guided",
    title: "Paint the heading",
    prompt: "Make h1 gold and 28px. Keep the braces and semicolons.",
    starter: "h1 {\n  color: ivory;\n  font-size: 16px;\n}",
    expectedOutput: "h1 {\n  color: gold;\n  font-size: 28px;\n}",
    hint: "Change ivory to gold and 16px to 28px.",
    lesson: "CSS selects an element, then lists property: value pairs. The semicolon ends each declaration.",
  }),
  challenge({
    id: "css-bug-colon",
    language: "css",
    track: "debug",
    title: "The missing colon",
    prompt: "This rule should set p to ivory. Fix the declaration.",
    starter: "p {\n  color ivory;\n}",
    expectedOutput: "p {\n  color: ivory;\n}",
    hint: "CSS needs a colon between color and ivory.",
    lesson: "If a declaration has no colon, the browser cannot tell the property from the value.",
    bugLine: 2,
    bugHint: "Line 2 writes color ivory with no colon, so the property and value never pair up.",
  }),
  challenge({
    id: "ruby-puts",
    language: "ruby",
    track: "guided",
    title: "puts a greeting",
    prompt: "Use puts to print Kepler.",
    starter: 'puts "Night"',
    expectedOutput: "Kepler",
    hint: "Change Night to Kepler.",
    lesson: "Ruby prints with puts. The string still needs quotes.",
  }),
  challenge({
    id: "cpp-cout",
    language: "cpp",
    track: "guided",
    title: "cout a number",
    prompt: "Print 9 using cout.",
    starter: '#include <iostream>\nusing namespace std;\nint main() {\n  cout << 4 + 4 << endl;\n  return 0;\n}',
    expectedOutput: "9",
    hint: "Change 4 + 4 to 4 + 5, or write 9.",
    lesson: "C++ streams values into cout. endl ends the line.",
  }),
  challenge({
    id: "swift-print",
    language: "swift",
    track: "guided",
    title: "Swift print",
    prompt: "Print Swift with print().",
    starter: 'print("Night")',
    expectedOutput: "Swift",
    hint: "Change the string to Swift.",
    lesson: "Swift uses print, like Python. Names are declared with let or var.",
  }),
  challenge({
    id: "sql-where",
    language: "sql",
    track: "guided",
    title: "Moons of Jupiter",
    prompt: "Select name from moons where planet is Jupiter, ordered by name.",
    starter: "SELECT name FROM moons;",
    expectedOutput: "name\nEuropa\nGanymede\nIo",
    hint: "Add WHERE planet = 'Jupiter' ORDER BY name.",
    lesson: "SELECT chooses columns. WHERE keeps matching rows. ORDER BY sorts the answer.",
  }),
  challenge({
    id: "sql-bug-table",
    language: "sql",
    track: "debug",
    title: "The wrong table",
    prompt: "This query should list organelle names. Fix the table.",
    starter: "SELECT name FROM moon;",
    expectedOutput: "name\nNucleus\nMitochondria\nRibosome",
    hint: "The table is organelles, not moon.",
    lesson: "A query can be grammatical and still ask the wrong table. Read the FROM clause.",
    bugLine: 1,
    bugHint: "Line 1 reads FROM moon, but the organelle rows live in the organelles table.",
  }),
  challenge({
    id: "py-function",
    language: "python",
    track: "guided",
    title: "A tiny function",
    prompt: "Write add(a, b) that returns a + b, then print add(2, 6).",
    starter: "def add(a, b):\n    return a + b\n\nprint(add(2, 3))",
    expectedOutput: "8",
    hint: "Change the call to add(2, 6).",
    lesson: "A function names a job. return hands the answer back to the caller.",
  }),
];

export function challengesFor(language: CodingLanguage) {
  return CODING_CHALLENGES.filter((item) => item.language === language);
}

export function challengeById(id: string) {
  return CODING_CHALLENGES.find((item) => item.id === id) ?? null;
}

function normalizeOutput(text: string) {
  return text.replace(/\r\n/g, "\n").trim();
}

function firstDiffLine(source: string, challengeItem: CodingChallenge, run: RunResult) {
  if (run.error) return run.error.line;
  if (challengeItem.bugLine) return challengeItem.bugLine;
  const lines = normalizeNewlines(source).split("\n");
  const starter = challengeItem.starter.split("\n");
  for (let i = 0; i < Math.max(lines.length, starter.length); i++) {
    if ((lines[i] ?? "") !== (starter[i] ?? "") && (lines[i] ?? "").trim()) return i + 1;
  }
  return 1;
}

export function emptyScore(): ScoreState {
  return { points: 0, streak: 0, bestStreak: 0, solved: [] };
}

export function evaluateCodingChallenge(
  challengeId: string,
  source: string,
  score: ScoreState = emptyScore(),
  completed?: RunResult,
): ChallengeVerdict {
  const item = challengeById(challengeId);
  if (!item) {
    return {
      passed: false,
      run: { ok: false, language: "python", output: "", steps: 0, error: { line: 1, message: "Unknown challenge.", explanation: "Pick a challenge from the list." } },
      expectedOutput: "",
      actualOutput: "",
      highlightLines: [1],
      explanation: "That challenge id is not in the Coding Lab.",
      pointsAwarded: 0,
      streak: score.streak,
    };
  }
  const run = completed ?? runCode(item.language, source);
  const actual = normalizeOutput(run.output);
  const expected = normalizeOutput(item.expectedOutput);
  const passed = run.ok && actual === expected;
  if (passed) {
    const already = score.solved.includes(item.id);
    const streak = already ? score.streak : score.streak + 1;
    const bonus = already ? 0 : Math.min(8, Math.max(0, streak - 1) * 2);
    return {
      passed: true,
      run,
      expectedOutput: expected,
      actualOutput: actual,
      highlightLines: [],
      explanation: item.lesson,
      pointsAwarded: already ? 0 : item.points + bonus,
      streak,
    };
  }
  const line = firstDiffLine(source, item, run);
  const explanation = run.error
    ? `${run.error.explanation} Offending line ${run.error.line}: ${run.error.message}`
    : item.bugHint && normalizeOutput(source) === normalizeOutput(item.starter)
      ? item.bugHint
      : `The console printed ${JSON.stringify(actual || "(nothing)")}, but this challenge wants ${JSON.stringify(expected)}. Check line ${line}, change one thing, and run again.`;
  return {
    passed: false,
    run,
    expectedOutput: expected,
    actualOutput: actual,
    highlightLines: [line],
    explanation,
    pointsAwarded: 0,
    streak: 0,
  };
}

export function applyScore(score: ScoreState, verdict: ChallengeVerdict, challengeId: string): ScoreState {
  if (!verdict.passed) return { ...score, streak: 0 };
  if (score.solved.includes(challengeId)) return { ...score, streak: verdict.streak };
  const streak = verdict.streak;
  return {
    points: score.points + verdict.pointsAwarded,
    streak,
    bestStreak: Math.max(score.bestStreak, streak),
    solved: [...score.solved, challengeId],
  };
}

export function coachAdvice(language: CodingLanguage, source: string, last: RunResult | ChallengeVerdict | null) {
  const run = last == null ? null : "passed" in last ? last.run : last;
  if (run && !run.ok && run.error) {
    return `Coach: line ${run.error.line} failed. ${run.error.explanation} Change only that line, then press Run.`;
  }
  if (last && "passed" in last && !last.passed) {
    return `Coach: ${last.explanation}`;
  }
  if (last && "passed" in last && last.passed) {
    return `Coach: that run matches. ${last.explanation} Try the next challenge before you add a new idea.`;
  }
  const lines = normalizeNewlines(source).split("\n").filter((line) => line.trim());
  if (!lines.length) return "Coach: start with one print. Read the output. Then add a second line.";
  if (language === "python" && lines.some((line) => /for .+ in range\(.+\)\s*$/.test(line))) {
    return "Coach: a Python for header needs a colon, then an indented body.";
  }
  if ((language === "javascript" || language === "typescript") && /console\.log/.test(source) === false) {
    return 'Coach: Tip: JavaScript shows things with console.log("like this").';
  }
  return "Coach: read the error to the end, change one thing, and run it again. If it got worse, undo that one thing.";
}
