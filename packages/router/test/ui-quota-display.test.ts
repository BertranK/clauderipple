import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ui = new URL("../../ui/", import.meta.url);
const app = readFileSync(new URL("app.js", ui), "utf8");
const i18n = readFileSync(new URL("i18n.js", ui), "utf8");
const dictStart = i18n.indexOf("const I18N = {");
const dictEnd = i18n.indexOf("\n};", dictStart);
const ko = new Function(i18n.slice(dictStart, dictEnd + 3) + "; return I18N.ko;")() as Record<string, string>;
const t = (key: string, vars: Record<string, unknown> = {}) => (ko[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));

function block(start: string, end: string) {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return app.slice(from, to);
}

type Element = { attrs: Record<string, unknown>; children: Element[]; addEventListener(): void };
const el = (_tag: string, attrs: Record<string, unknown> = {}, children: Element[] = []): Element =>
  ({ attrs, children: children.filter(Boolean), addEventListener() {} });

function dashboard() {
  const make = new Function("t", "el", `
    const CURRENT_LANG = "ko", providerDetailGeneration = 0;
    const $ = () => null, hint = () => null, accountPoolBadges = () => [];
    let quotaRemaining = false;
    ${block("function quotaPercentText(", "function quotaLine(")}
    ${block("function chatgptQuotaText(", "async function patchChatgptAccount(")}
    ${block("function renderChatgptAccountRows(", "let googleLoginBusy")}
    return {
      statusChatgptAccount, renderChatgptAccountRows,
      showRemaining: (value) => { quotaRemaining = value; },
    };
  `);
  return make(t, el) as {
    statusChatgptAccount(account: unknown): Element;
    renderChatgptAccountRows(target: { replaceChildren(...children: Element[]): void }, data: unknown, name: string, generation: number): void;
    showRemaining(value: boolean): void;
  };
}

test("status puts credits after the cooldown badge and the account card puts them after the quota", () => {
  const dashboardUi = dashboard();
  const account = {
    label: "ChatGPT", source: "codex", state: "cooling", cooldownSeconds: 240,
    quota: { credits: { has_credits: true, balance: "36031.1100185" }, rate_limits: { primary: { used_percent: 100, window_minutes: 300 } } },
  };
  for (const remaining of [false, true]) {
    dashboardUi.showRemaining(remaining);
    const quotaText = remaining ? "5시간 0% 남음" : "5시간 100% 사용";
    const status = dashboardUi.statusChatgptAccount(account);
    assert.equal(status.children[0]?.children[1]?.attrs.text, "4분 후 재사용 가능");
    assert.equal(status.children[1]?.attrs.text, "남은 크레딧 36,031.11");
    assert.equal(status.children[2]?.attrs.text, quotaText);
    const rows: Element[] = [];
    dashboardUi.renderChatgptAccountRows({ replaceChildren: (...children) => rows.push(...children) }, { accounts: [account] }, "gpt", 0);
    const children = rows[0]?.children[0]?.children ?? [];
    const quota = children.findIndex((node) => node.attrs.class === "small account-quota");
    assert.equal(children[quota]?.attrs.text, quotaText);
    assert.equal(children[quota + 1]?.attrs.text, "남은 크레딧 36,031.11");
  }
  const withoutCredits = dashboardUi.statusChatgptAccount({ ...account, quota: { ...account.quota, credits: { has_credits: false, balance: "0" } } });
  assert.ok(withoutCredits.children.every((child) => child.attrs.class !== "status-account-credits"));
});
