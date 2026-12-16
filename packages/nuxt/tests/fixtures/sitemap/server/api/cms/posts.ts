import { posts } from "../../../cms";

// The fixture's CMS API: the English slug of every post, a deleted one (`gone`) included.
// POST /api/cms/posts?down=1 makes it fail until POST /api/cms/posts?down=0.
const state = { down: false };

export default defineEventHandler((event) => {
  if (event.method === "POST") {
    state.down = getQuery(event).down === "1";
    return { down: state.down };
  }
  if (state.down) throw createError({ statusCode: 503, statusMessage: "CMS unavailable" });
  return [...posts.map((post) => ({ slug: post.en })), { slug: "gone" }];
});
