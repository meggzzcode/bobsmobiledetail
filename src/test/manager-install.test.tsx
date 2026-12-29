import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeAppPrompt } from "@/components/manager/InstallApp";
import { mapsLink } from "@/features/manager/travel";

const pwa = vi.hoisted(() => ({
  app: {
    ready: true,
    standalone: false,
    ios: true,
    done: false,
    install: null as null | (() => void),
    markDone: vi.fn(),
  },
  push: { state: "off", enable: vi.fn() },
}));
vi.mock("@/features/manager/pwa", () => ({
  useInstall: () => pwa.app,
  usePush: () => pwa.push,
}));

afterEach(() => {
  cleanup();
  Object.assign(pwa.app, { standalone: false, done: false, install: null });
  pwa.push.state = "off";
});

describe("add to your phone", () => {
  it("shows the iPhone steps and can be dismissed", () => {
    render(<HomeAppPrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Show me how" }));
    expect(screen.getByTestId("install-guide")).toHaveTextContent("Add to Home Screen");
    fireEvent.click(screen.getByRole("button", { name: "I’ve done this" }));
    expect(pwa.app.markDone).toHaveBeenCalled();
  });
  it("uses Android's own install button when offered", () => {
    pwa.app.install = vi.fn();
    render(<HomeAppPrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Add to phone" }));
    expect(pwa.app.install).toHaveBeenCalled();
  });
  it("in the installed app shows only the notification prompt, until notifications are on", () => {
    pwa.app.standalone = true;
    render(<HomeAppPrompt />);
    expect(screen.queryByText("Add to your phone")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Turn on notifications" }));
    expect(pwa.push.enable).toHaveBeenCalled();
    cleanup();
    pwa.push.state = "on";
    render(<HomeAppPrompt />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("check miles in Maps", () => {
  it("starts from the saved address, or Hiram, never the current location", () => {
    expect(mapsLink("", "12 Sample St, Hiram")).toContain(
      "origin=Hiram%2C%20GA%2030141&destination=12%20Sample%20St%2C%20Hiram",
    );
    expect(mapsLink("1 Park St", "x")).toContain("origin=1%20Park%20St");
  });
});
