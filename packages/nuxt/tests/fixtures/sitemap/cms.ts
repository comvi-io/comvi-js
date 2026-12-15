// The CMS of the fixture: each post's slug in every locale.
export const posts: Record<"en" | "de" | "fr", string>[] = [
  { en: "hello", de: "hallo", fr: "bonjour" },
  { en: "launch", de: "start", fr: "lancement" },
  // A slug with a character reserved in URLs: one encoded path segment.
  { en: "c#-primer", de: "c#-einstieg", fr: "c#-introduction" },
];
