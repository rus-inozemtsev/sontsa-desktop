/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/matchMedia
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/dataset
 */

/**
 * Describes the state of the window in the data attributes of the document.
 *
 * - `data-theme` — follows the color scheme of the system
 * - `data-window` — marks a window without the focus
 */
export function watchAppearance() {
  const { dataset } = document.documentElement;
  const darkScheme = matchMedia("(prefers-color-scheme: dark)");

  function updateTheme() {
    if (darkScheme.matches) {
      dataset.theme = "dark";
    } else {
      delete dataset.theme;
    }
  }

  updateTheme();
  darkScheme.addEventListener("change", updateTheme);
  window.addEventListener("blur", () => {
    dataset.window = "inactive";
  });
  window.addEventListener("focus", () => {
    delete dataset.window;
  });
}
