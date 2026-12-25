// Shared by the browser tests that run with online storage on: sign in (or create the account) when the app asks, then give the name.
export async function begin(page, name, email = "tester@x.y") {
  await page.waitForSelector(".welcome input");
  if (await page.isVisible("input[type=email]")) {
    await page.fill("input[type=email]", email); await page.fill("input[type=password]", "secret1");
    await page.check("#accept-terms");
    await page.tap(".btn:text-is('Create account')");
    const next = page.locator(".welcome input[type=text]").or(page.locator(".card")).or(page.getByText("already an account"));
    await next.first().waitFor();
    if (await page.isVisible("text=already an account")) await page.tap(".btn:text-is('Sign in')");
    await page.locator(".welcome input[type=text]").or(page.locator(".card")).first().waitFor();   // an account that has its name goes straight in
    if (await page.isVisible(".card")) return;
  }
  if ((await page.getAttribute(".welcome input[type=text]", "readonly")) === null) await page.fill(".welcome input[type=text]", name);
  await page.tap(".welcome .btn.primary");
}
