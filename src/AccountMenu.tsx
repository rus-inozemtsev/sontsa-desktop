/**
 * @see https://base-ui.com/react/components/menu
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://v2.tauri.app/plugin/opener/
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ChevronsUpDown } from "lucide-react";
import { signIn, signOut, useAccount } from "@/account";
import { Avatar } from "@/Avatar";
import { showError } from "@/error";
import { Key } from "@/Key";
import { SettingsDialog } from "@/SettingsDialog";
import { HELP_KEYS, SETTINGS_KEYS } from "@/shortcuts";
import { ShortcutsDialog } from "@/ShortcutsDialog";

/** Address of the documentation. */
const DOCS_URL = "https://plotno.by/docs/sontsa";

/** Event that asks to open the settings. */
const SETTINGS_EVENT = "settings-requested";

type ItemProps = { keys?: string; onClick: () => void; children: ReactNode };

/** Renders an item of the menu with its shortcut. */
function Item({ keys, onClick, children }: ItemProps) {
  return (
    <Menu.Item
      onClick={onClick}
      className="flex h-8 cursor-default items-center justify-between gap-4 rounded-control px-2 outline-none select-none data-highlighted:bg-hover"
    >
      {children}
      {keys && <Key>{keys}</Key>}
    </Menu.Item>
  );
}

/**
 * Renders the avatar of the user that opens the menu of the profile.
 *
 * - wide form — shows the name next to the avatar
 * - signed out — shows an empty avatar and offers to sign in
 * - opens the settings, also on a request from the menu bar, the list of keys and the documentation
 * - keeps the keyboard events of the menu away from the editor
 */
export function AccountMenu({ isWide }: { isWide: boolean }) {
  const account = useAccount();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [areSettingsOpen, setAreSettingsOpen] = useState(false);
  const [areKeysOpen, setAreKeysOpen] = useState(false);
  const name = account && (account.name?.trim() || account.email);
  const title = name ?? "Not signed in";

  useEffect(() => {
    const unlisten = listen(SETTINGS_EVENT, () => setAreSettingsOpen(true));
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  /** Signs the user in and shows a message if it fails. */
  async function handleSignIn() {
    setIsSigningIn(true);
    try {
      await signIn();
    } catch (error) {
      await showError(error, "Failed to sign in");
    } finally {
      setIsSigningIn(false);
    }
  }

  /** Signs the user out and shows a message if it fails. */
  async function handleSignOut() {
    try {
      await signOut();
    } catch (error) {
      await showError(error, "Failed to sign out");
    }
  }

  return (
    <>
      <Menu.Root modal={false}>
        <Menu.Trigger
          ref={triggerRef}
          title={isWide ? undefined : title}
          aria-label={`Profile: ${title}`}
          className={`flex h-11 shrink-0 items-center gap-2.5 rounded-control text-left outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-field data-popup-open:bg-hover ${isWide ? "px-2" : "justify-center"}`}
        >
          <Avatar name={name} />
          {isWide && (
            <>
              <span className="min-w-0 truncate">{title}</span>
              <ChevronsUpDown className="ml-auto size-3.5 shrink-0 text-faint" />
            </>
          )}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            side="top"
            align="start"
            sideOffset={6}
            className="z-20"
          >
            <Menu.Popup
              onKeyDown={(event) => event.stopPropagation()}
              className="w-56 rounded-panel border bg-surface p-1.5 text-sm shadow-xl outline-none"
            >
              {account ? (
                <p className="truncate px-2 pt-1 pb-2 text-xs text-muted">
                  {account.email}
                </p>
              ) : (
                <>
                  <Item onClick={handleSignIn}>
                    {isSigningIn ? "Open the sign-in page again" : "Sign in"}
                  </Item>
                  <Menu.Separator className="my-1.5 border-t" />
                </>
              )}
              <Item
                keys={SETTINGS_KEYS}
                onClick={() => setAreSettingsOpen(true)}
              >
                Settings
              </Item>
              <Item keys={HELP_KEYS} onClick={() => setAreKeysOpen(true)}>
                Keys
              </Item>
              <Item
                onClick={() =>
                  openUrl(DOCS_URL).catch((error) =>
                    showError(error, "Failed to open the documentation"),
                  )
                }
              >
                Docs
              </Item>
              {account && (
                <>
                  <Menu.Separator className="my-1.5 border-t" />
                  <Item onClick={handleSignOut}>Sign out</Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <SettingsDialog
        isOpen={areSettingsOpen}
        onOpenChange={setAreSettingsOpen}
        returnFocusRef={triggerRef}
      />
      <ShortcutsDialog
        isOpen={areKeysOpen}
        onOpenChange={setAreKeysOpen}
        returnFocusRef={triggerRef}
      />
    </>
  );
}
