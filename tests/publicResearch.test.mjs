import { test } from "node:test";
import assert from "node:assert/strict";
import { announcements } from "../work/atlas-test/announcements.js";
import {
  products,
  disclosures,
  disclosureFor,
  checkDisclosure,
  participantsBySource,
  roles,
  publicHistory,
  publicName,
  milestones,
} from "../work/atlas-test/publicResearch.js";

test("each structured disclosure resolves to one original public USD statement", () => {
  assert.deepEqual(new Set(Object.keys(products)), new Set(announcements.map((a) => a.issuer)));
  for (const d of disclosures) {
    const links = announcements.filter((a) => disclosureFor(a) === d);
    assert.equal(links.length, 1);
    assert.equal(links[0].currency, undefined);
    assert.ok(d.lines.some((l) => l[1] === links[0].amount) || d.control?.amount === links[0].amount);
    if (d.control) assert.ok(checkDisclosure(d).valid);
  }
  assert.equal(
    checkDisclosure({
      ...disclosures[0],
      lines: [
        ["Equity", 10000],
        ["Loan", 2750],
        ["Limit", 2400],
      ],
    }).valid,
    false,
  );
  assert.throws(() => checkDisclosure({ ...disclosures[0], control: { amount: 5500, indices: [1, 1] } }));
  assert.equal(disclosures.find((d) => d.issuer === "Mercor").lines[1][1], null);
});

test("public identities are scoped to statements and milestones never become rounds", () => {
  assert.equal(announcements.flatMap(roles).length, Object.values(participantsBySource).flat().length);
  assert.equal(publicHistory("Cursor", "a16z").length, 1);
  assert.equal(publicHistory("Harvey", "Sequoia Capital").length, 2);
  assert.equal(publicName("SoftBank Vision Fund"), "SoftBank Vision Fund");
  for (const event of milestones) assert.ok(!announcements.some((a) => a.url === event.url));
});
