/**
 * @see https://github.com/remarkjs/react-markdown#api
 * @see https://v2.tauri.app/plugin/opener/
 * @see https://tailwindcss.com/docs/adding-custom-styles#using-arbitrary-variants
 */
import Markdown from "react-markdown";
import { openUrl } from "@tauri-apps/plugin-opener";
import { showError } from "@/error";

/**
 * Renders an answer of Claude.
 *
 * - formats the Markdown text without pictures
 * - opens links in the browser
 */
export function ChatAnswer({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 wrap-anywhere select-text [&_code]:rounded [&_code]:bg-hover [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-hover [&_pre]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        disallowedElements={["img"]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              className="underline"
              onClick={(event) => {
                event.preventDefault();
                if (href) {
                  openUrl(href).catch(showError);
                }
              }}
            >
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
