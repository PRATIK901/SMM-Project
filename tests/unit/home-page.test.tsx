import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Home from "@/app/page";
import { APP_NAME } from "@/config/brand";

describe("home page", () => {
  it("shows the app name from the brand config", () => {
    render(<Home />);
    expect(
      screen.getByRole("heading", { level: 1, name: APP_NAME }),
    ).toBeDefined();
  });
});
