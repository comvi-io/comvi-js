export default defineNuxtRouteMiddleware((to) => {
  if (to.path === "/br") return navigateTo("/");
  if (to.path === "/en/old") return navigateTo("/de/preise");
});
