import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { mount } from "@vue/test-utils";
import ModalHeader from "../src/components/editModal/ModalHeader.vue";

function header(key: string, ns: string) {
  return mount(ModalHeader, {
    props: {
      translationKey: ref(key),
      translationNamespace: ref(ns),
      languages: [],
      selectedLanguageCodes: [],
    },
    global: {
      stubs: {
        DialogTitle: { template: "<h2><slot /></h2>" },
        DialogDescription: { template: "<p><slot /></p>" },
      },
    },
  });
}

/** The pieces of the key line a translator reads under the title, in order. */
const keyLine = (wrapper: ReturnType<typeof header>) =>
  [...wrapper.find("p > span").element.children]
    .map((piece) => piece.textContent?.trim() ?? "")
    .filter(Boolean);

describe("ModalHeader key line", () => {
  // The same key in two namespaces is two different strings on the platform.
  it("names the namespace of a key outside the default one", () => {
    expect(keyLine(header("greeting", "account"))).toEqual(["Key:", "greeting", "(account)"]);
  });

  // The hover label and the key picker leave the default namespace unnamed; so does the header.
  it("leaves the default namespace unnamed, as the hover label and the key picker do", () => {
    expect(keyLine(header("greeting", "default"))).toEqual(["Key:", "greeting"]);
  });

  it("tells the same key in two namespaces apart", () => {
    expect(keyLine(header("greeting", "account"))).not.toEqual(
      keyLine(header("greeting", "default")),
    );
  });
});

// A long key or namespace is cut with an ellipsis so the header's controls stay on screen; the
// whole name is still one hover away.
describe("ModalHeader long names", () => {
  it("the key and the namespace carry their full text as a title", () => {
    const key = "checkout.summary.".repeat(8) + "total";
    const wrapper = header(key, "marketing-landing-pages-2026");

    expect({
      key: wrapper.find("code").attributes("title"),
      namespace: wrapper.find("p > span > span:last-of-type").attributes("title"),
    }).toEqual({ key, namespace: "marketing-landing-pages-2026" });
  });
});
