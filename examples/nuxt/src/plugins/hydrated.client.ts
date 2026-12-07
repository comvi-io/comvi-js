// A marker the end-to-end suite waits for: <html data-hydrated="true"> once a page has hydrated.
// An app does not need it.
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook("page:finish", () => {
    document.documentElement.dataset.hydrated = "true";
  });
});
