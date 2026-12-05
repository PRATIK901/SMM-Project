import { expect, test } from "@playwright/test";

import { createWorkspace, signUp } from "./helpers";
import { newTestUser } from "./test-users";

/**
 * Media library end to end, against the real Supabase Storage bucket:
 * upload (checked by bytes), thumbnails, search, type filter, URL import
 * refusal, and delete. Every uploaded file is deleted again at the end.
 */

// A valid 1x1 PNG.
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test("upload, find, filter and delete media", async ({ page }) => {
  test.setTimeout(180_000);
  const owner = newTestUser("media");
  const gotSession = await signUp(page, owner);
  test.skip(!gotSession, "Supabase email confirmation is ON.");
  await createWorkspace(page, `E2E Media ${Date.now()}`);

  await page.goto("/app/media");
  await expect(
    page.getByText("Each network has its own media rules"),
  ).toBeVisible();
  await expect(page.getByText("No files yet.")).toBeVisible();
  await expect(page.getByText(/up to 50 MiB each/)).toBeVisible();

  const picker = page.getByLabel("Choose files to upload");
  const files = page.getByRole("list", { name: "Media files" });

  // A text file named .png is refused by its bytes.
  await picker.setInputFiles({
    name: "not-really.png",
    mimeType: "image/png",
    buffer: Buffer.from("this is plain text, not an image"),
  });
  await expect(
    page
      .getByRole("list", { name: "Uploads" })
      .getByText("That file type isn't supported."),
  ).toBeVisible();

  await picker.setInputFiles([
    { name: "pixel.png", mimeType: "image/png", buffer: PIXEL_PNG },
    { name: "brochure.pdf", mimeType: "application/pdf", buffer: PDF },
  ]);
  await expect(page.getByText("2 files uploaded.")).toBeVisible({
    timeout: 60_000,
  });
  const pixel = files.getByRole("listitem", { name: "pixel.png" });
  const brochure = files.getByRole("listitem", { name: "brochure.pdf" });
  await expect(pixel).toBeVisible();
  await expect(pixel.getByText("Photo")).toBeVisible();
  await expect(brochure.getByText("Document")).toBeVisible();
  // The thumbnail is a signed URL that really loads.
  const thumb = pixel.locator("img");
  await expect(thumb).toHaveAttribute("src", /\/storage\/v1\/object\/sign\//);
  await expect
    .poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1);

  // Search by file name, then filter by type.
  await page.getByLabel("File name").fill("PIX");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=PIX/);
  await expect(pixel).toBeVisible();
  await expect(brochure).toHaveCount(0);

  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/app\/media$/);
  // Clearing also empties the search box.
  await expect(page.getByLabel("File name")).toHaveValue("");
  await page.getByLabel("Type").selectOption("DOCUMENT");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(brochure).toBeVisible();
  await expect(pixel).toHaveCount(0);
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/app\/media$/);

  // Upload from a URL: the server won't fetch private addresses.
  await page.getByRole("button", { name: "Upload from a URL" }).click();
  const dialog = page.getByRole("dialog", { name: "Upload from a URL" });
  await dialog.getByLabel("File URL").fill("http://127.0.0.1:9/secret.png");
  await dialog.getByRole("button", { name: "Add file" }).click();
  await expect(dialog.getByText(/can't be used/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Delete both files.
  for (const name of ["pixel.png", "brochure.pdf"]) {
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await page.getByRole("button", { name: "Delete file" }).click();
    await expect(page.getByText("File deleted.")).toBeVisible();
    await expect(files.getByRole("listitem", { name })).toHaveCount(0);
  }
  await expect(page.getByText("No files yet.")).toBeVisible();

  // Every step is in the audit log.
  await page.goto("/app/settings/audit-log");
  await expect(page.getByText("Uploaded a media file").first()).toBeVisible();
  await expect(page.getByText("Deleted a media file").first()).toBeVisible();
});
