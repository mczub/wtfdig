<!-- @ts-nocheck -->
<script lang="ts">
  // @ts-nocheck
  import '../app.css';
  import { ToastProvider } from '$lib/components/ui';
  import * as Sidebar from '$lib/components/ui/sidebar';
  import AppSidebar from '$lib/components/app-sidebar.svelte';
  import ThemeToggle from '$lib/components/theme-toggle.svelte';
  import Separator from '$lib/components/ui/separator/separator.svelte';
  import { base } from '$app/paths';

  interface Props {
    children?: import('svelte').Snippet;
  }
  let { children }: Props = $props();
</script>

<ToastProvider>
  <Sidebar.Provider>
    <AppSidebar />
    <main class="grow flex flex-col">
      <header class="container px-4 mx-auto md:py-4">
        <div class="container grid grid-cols-3 items-center justify-between">
          <Sidebar.Trigger />
          <a
            href="{base}/"
            class="flex flex-row items-center text-2xl font-semibold my-4 md:my-0 justify-self-center gap-1"
            >WTFDIG<img
              width="32"
              height="32"
              decoding="async"
              src="{base}/wtfdig-small-64.webp"
              alt="WTFDIG logo"
            /></a
          >
          <div class="flex items-center gap-3 justify-self-end">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {@render children?.()}

      <Separator />

      <footer class="p-4 mt-auto container px-4 lg:px-8 mx-auto my-4">
        <div class="grid grid-cols-1 lg:grid-cols-2 w-full justify-between">
          <div class="text-sm text-gray-500 dark:text-gray-400">
            <div>
              Comments? Questions? Something incorrect? Check the <a class="anchor" href="{base}/faq"
                >FAQ</a
              > or <a
                target="_blank"
                rel="noopener noreferrer"
                class="anchor"
                href="https://docs.google.com/forms/d/e/1FAIpQLScJEJ43FKjSRJ2MyLuGXznce-P_SQNyPLWga_Xme_CJKPiQIQ/viewform?usp=header"
                >let me know.</a
              >
            </div>
            <div>
              FINAL FANTASY is a registered trademark of Square Enix Holdings Co., Ltd. FINAL
              FANTASY XIV © SQUARE ENIX
            </div>
          </div>
          <div class="text-sm text-gray-500 dark:text-gray-400 lg:text-end mt-4 lg:mt-0">
            <div>Made by Mara Kaminagi @ Adamantoise</div>
            <div>
              You can find me on <a
                target="_blank"
                rel="noopener noreferrer"
                class="anchor"
                href="https://bsky.app/profile/shittyidiot.com">Bluesky</a
              >
              or
              <a target="_blank" rel="noopener noreferrer" class="anchor" href="https://x.com/mczub"
                >Twitter</a
              >
            </div>
            <div>
              Really love the site? <a
                target="_blank"
                rel="noopener noreferrer"
                class="anchor"
                href="https://ko-fi.com/mczub">Buy me a coffee!</a
              >
            </div>
          </div>
        </div>
      </footer>
    </main>
  </Sidebar.Provider>
</ToastProvider>
