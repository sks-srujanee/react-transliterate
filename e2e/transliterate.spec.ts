import { expect, Page, test } from "@playwright/test";

// Google Input Tools is never called from the tests, so they stay offline
// and deterministic.
const GOOGLE = ["খানক", "থানক"];

test.beforeEach(async ({ page }) => {
  // the example's own dictionary file is sample data that changes freely
  await page.route("**/dictionary.json", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ bn: { thank: ["থেংক"] } }),
    }),
  );
  await page.route("**/inputtools.google.com/request**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(["SUCCESS", [["thank", GOOGLE, [], {}]]]),
    }),
  );
  await page.goto("/");
  await page.getByLabel("Language").selectOption("bn");
});

const input = (page: Page) => page.locator("#react-transliterate-input");
// scoped to the suggestion list: the language dropdown also has options
const options = (page: Page) =>
  page.getByRole("listbox").getByRole("option");

test("shows corrected dictionary words before the Google suggestions", async ({
  page,
}) => {
  await input(page).click();
  await input(page).pressSequentially("thank");
  await expect(options(page).first()).toHaveText("থেংক");
  await expect(options(page)).toHaveText(["থেংক", ...GOOGLE, "thank"]);
});

test("picking a suggestion with the keyboard inserts it and a space", async ({
  page,
}) => {
  await input(page).click();
  await input(page).pressSequentially("thank");
  await expect(options(page).first()).toHaveText("থেংক");
  await page.keyboard.press("Enter");
  await expect(input(page)).toHaveValue("থেংক ");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("clicking a suggestion inserts it", async ({ page }) => {
  await input(page).click();
  await input(page).pressSequentially("thank");
  await options(page).nth(1).click();
  await expect(input(page)).toHaveValue("খানক ");
});

test("escape hides the box and typing again brings it back", async ({
  page,
}) => {
  await input(page).click();
  await input(page).pressSequentially("thank");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(input(page)).toHaveValue("thank");
  await input(page).pressSequentially("s");
  await expect(page.getByRole("listbox")).toBeVisible();
});

test("editing the middle of a word only replaces the text before the caret", async ({
  page,
}) => {
  await input(page).click();
  await input(page).fill("thankyou");
  await input(page).evaluate((el: HTMLInputElement) =>
    el.setSelectionRange(5, 5),
  );
  await input(page).pressSequentially("x");
  await expect(options(page).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(input(page)).toHaveValue(/ you$/);
});

test("local trigger lists open instantly for [", async ({ page }) => {
  await input(page).click();
  await input(page).pressSequentially("[no");
  await expect(options(page).first()).toHaveText(/\[no/);
});

test("the color pickers theme the suggestion box", async ({ page }) => {
  await page
    .getByLabel("Box background")
    .evaluate((el: HTMLInputElement) => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(el, "#101010");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await input(page).click();
  await input(page).pressSequentially("thank");
  await expect(page.getByRole("listbox")).toHaveCSS(
    "background-color",
    "rgb(16, 16, 16)",
  );
});

// every editor in the example shares one value, so each gets its own test
for (const [name, id] of [
  ["textarea", "react-transliterate-textarea"],
  ["rich (contentEditable) editor", "react-transliterate-contenteditable"],
  ["Material UI input", "react-transliterate-material-ui-input"],
]) {
  test(`works in the ${name}`, async ({ page }) => {
    const field = page.locator(`#${id}`);
    await field.click();
    await field.pressSequentially("thank");
    await expect(options(page).first()).toHaveText("থেংক");
    await page.keyboard.press("Enter");
    await expect(options(page)).toHaveCount(0);
  });
}
