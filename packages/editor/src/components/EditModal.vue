<script setup lang="ts">
import { type Ref, ref, watch, provide, inject, onUnmounted, computed, unref } from "vue";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ModalHeader from "@/components/editModal/ModalHeader.vue";
import ModalFooter from "@/components/editModal/ModalFooter.vue";
import ModalBody from "@/components/editModal/ModalBody.vue";
import { useTranslations } from "@/composables/useTranslations";
import { getLanguages } from "@/services/languageService";
import { isDemoMode } from "@/config/api";
import { TOAST_INJECTION_KEY } from "@/composables/useToast";
import type { Language } from "@/types";
import type { Target } from "@/adapter";
import {
  persistSelectedLanguages,
  restoreSelectedLanguages,
} from "@/utils/languageSelectionStorage";

const toast = inject(TOAST_INJECTION_KEY);

const props = defineProps<{
  open: Ref<boolean>;
  translationKey: Ref<string>;
  translationNamespace: Ref<string>;
  translationInstanceId: Ref<string | undefined>;
  /** The instance a save writes back into. */
  translationTarget?: Ref<Target | undefined>;
}>();

const isInDemoMode = computed(() => {
  const instanceId = unref(props.translationInstanceId);
  return isDemoMode(instanceId);
});

const emit = defineEmits<{ (e: "update:open", value: boolean): void }>();

const isOpenInternal = ref(props.open.value);
const languages = ref<Language[]>([]);
const isLoadingLanguages = ref(true);
const selectedLanguageCodes = ref<string[]>([]);
let latestLanguageRequestId = 0;

watch(isOpenInternal, (value) => {
  emit("update:open", value);
});

watch(props.open, (value) => {
  isOpenInternal.value = value;
});

async function loadLanguagesForCurrentInstance(): Promise<void> {
  const requestId = ++latestLanguageRequestId;
  isLoadingLanguages.value = true;
  languages.value = [];
  selectedLanguageCodes.value = [];

  try {
    const instanceId = unref(props.translationInstanceId);
    const loadedLanguages = await getLanguages(instanceId);
    if (requestId !== latestLanguageRequestId) {
      return;
    }

    languages.value = loadedLanguages;
    selectedLanguageCodes.value = restoreSelectedLanguages(loadedLanguages);
  } catch (error) {
    if (requestId !== latestLanguageRequestId) {
      return;
    }

    console.error("[@comvi/editor] Failed to load languages:", error);
    languages.value = [];
    selectedLanguageCodes.value = [];
  } finally {
    if (requestId === latestLanguageRequestId) {
      isLoadingLanguages.value = false;
    }
  }
}

watch(
  () => [isOpenInternal.value, unref(props.translationInstanceId)],
  ([open]) => {
    if (open) {
      void loadLanguagesForCurrentInstance();
    }
  },
  { immediate: true },
);

watch(
  selectedLanguageCodes,
  (newCodes) => {
    if (languages.value.length === 0) {
      return;
    }
    persistSelectedLanguages(newCodes);
  },
  { deep: true },
);

const filteredLanguages = computed(() => {
  return languages.value.filter((lang) => selectedLanguageCodes.value.includes(lang.code));
});

const translationManager = useTranslations(
  languages,
  props.translationInstanceId,
  props.translationTarget,
);

provide("translationManager", translationManager);

provide("isInDemoMode", isInDemoMode);

watch(
  () => [
    isOpenInternal.value,
    unref(props.translationKey),
    unref(props.translationNamespace),
    unref(props.translationInstanceId),
  ],
  () => {
    if (isOpenInternal.value) {
      translationManager.loadTranslation(
        unref(props.translationKey),
        unref(props.translationNamespace),
      );
    }
  },
  { immediate: true },
);

async function handleSaveOnly() {
  // A new load replaces the state object; a save that settles after that
  // belongs to a session the user already left and reports nothing here.
  const sessionState = translationManager.state.value;
  // The outcome of this save replaces whatever an earlier one reported.
  toast?.toasts.value.forEach((item) => toast.removeToast(item.id));
  const savedData = await translationManager.saveTranslation();
  if (translationManager.state.value !== sessionState) {
    return null;
  }
  if (savedData) {
    toast?.addToast({
      title: "Saved",
      description: translationManager.state.value.error ?? "Translation saved successfully",
      variant: "success",
    });
  } else if (translationManager.state.value.error) {
    toast?.addToast({
      title: "Error",
      description: translationManager.state.value.error,
      variant: "error",
    });
  }
  return savedData;
}

async function handleSaveAndClose() {
  const savedData = await handleSaveOnly();
  if (savedData && !translationManager.hasUnsavedChanges.value) {
    isOpenInternal.value = false;
  }
}

provide("handleSaveOnly", handleSaveOnly);
provide("handleSaveAndClose", handleSaveAndClose);

// Keyboard shortcut: Ctrl/Cmd+S to save (without closing)
function handleKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key === "s") {
    event.preventDefault();
    event.stopPropagation();
    if (
      translationManager.hasUnsavedChanges.value &&
      !translationManager.state.value.isLoading &&
      !translationManager.isSaving.value
    ) {
      handleSaveOnly();
    }
  }
}

// Immediate: the modal is usually mounted already open, with no false → true change.
watch(
  isOpenInternal,
  (open) => {
    if (open) {
      document.addEventListener("keydown", handleKeydown);
    } else {
      document.removeEventListener("keydown", handleKeydown);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  document.removeEventListener("keydown", handleKeydown);
});

const showUnsavedWarning = ref(false);

function tryClose() {
  if (translationManager.isSaving.value) return;
  if (translationManager.hasUnsavedChanges.value) {
    showUnsavedWarning.value = true;
  } else {
    isOpenInternal.value = false;
  }
}

provide("tryClose", tryClose);

function forceClose() {
  if (translationManager.isSaving.value) return;
  showUnsavedWarning.value = false;
  isOpenInternal.value = false;
}

function handleEscapeKeyDown(event: KeyboardEvent) {
  if (translationManager.isSaving.value) {
    event.preventDefault();
    return;
  }
  if (translationManager.hasUnsavedChanges.value) {
    event.preventDefault();
    showUnsavedWarning.value = true;
  }
}

function handleInteractOutside(event: Event) {
  if (translationManager.isSaving.value) {
    event.preventDefault();
    return;
  }
  if (translationManager.hasUnsavedChanges.value) {
    event.preventDefault();
    showUnsavedWarning.value = true;
    return;
  }

  isOpenInternal.value = false;
}
</script>

<template>
  <Dialog v-model:open="isOpenInternal">
    <DialogContent
      hide-close-button
      :class="isInDemoMode ? 'w-full max-w-lg' : 'w-full max-w-6xl'"
      @escape-key-down="handleEscapeKeyDown"
      @interact-outside="handleInteractOutside"
    >
      <div v-if="isInDemoMode" class="flex flex-col p-6">
        <div class="flex items-center gap-3 mb-6">
          <div
            class="p-3 bg-warn/12 text-warn border border-warn/30 flex items-center justify-center"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-6 w-6"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                clip-rule="evenodd"
              />
            </svg>
          </div>
          <div>
            <DialogTitle class="text-lg font-semibold text-foreground">
              API Key Not Configured
            </DialogTitle>
            <DialogDescription class="text-sm text-muted-foreground">
              Configure an API key to edit translations
            </DialogDescription>
          </div>
        </div>

        <div class="bg-surface-2 border border-border p-4 mb-6">
          <div class="text-[10px] font-mono tracking-mono uppercase text-muted-foreground mb-1">
            Translation Key
          </div>
          <div class="font-mono text-sm text-foreground break-all">{{ translationKey }}</div>
          <div v-if="translationNamespace" class="mt-3">
            <div class="text-[10px] font-mono tracking-mono uppercase text-muted-foreground mb-1">
              Namespace
            </div>
            <div class="font-mono text-sm text-foreground">{{ translationNamespace }}</div>
          </div>
        </div>

        <Button class="w-full" @click="isOpenInternal = false"> Close </Button>
      </div>

      <div v-else class="flex flex-col h-[90vh] max-h-[90vh] min-w-0">
        <DialogHeader>
          <ModalHeader
            :translation-key="translationKey"
            :translation-namespace="translationNamespace"
            :languages="languages"
            :selected-language-codes="selectedLanguageCodes"
            @update:selected-language-codes="selectedLanguageCodes = $event"
          />
        </DialogHeader>
        <ModalBody
          :translation-key="translationKey"
          :translation-namespace="translationNamespace"
          :languages="filteredLanguages"
          :is-loading-languages="isLoadingLanguages"
        />
        <DialogFooter>
          <ModalFooter @close-modal="tryClose" />
        </DialogFooter>
      </div>
    </DialogContent>
  </Dialog>

  <Dialog v-model:open="showUnsavedWarning">
    <DialogContent class="w-full max-w-sm p-6">
      <DialogHeader>
        <DialogTitle>Unsaved Changes</DialogTitle>
        <DialogDescription>
          You have unsaved changes. Are you sure you want to close?
        </DialogDescription>
      </DialogHeader>
      <div class="flex justify-end gap-2 mt-4">
        <Button variant="outline" @click="showUnsavedWarning = false">Keep Editing</Button>
        <Button
          variant="destructive"
          :disabled="translationManager.isSaving.value"
          @click="forceClose"
          >Discard</Button
        >
      </div>
    </DialogContent>
  </Dialog>
</template>
