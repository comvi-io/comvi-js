// The visitor's name, shared by every page: "Ada", then whatever the greeting card's
// input says. `useState` carries the server's starting value into the browser.
export function useVisitorName() {
  return useState("name", () => "Ada");
}
