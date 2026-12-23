/**
 * @see https://react.dev/reference/react/useEffect
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { type Ref, useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { ActionButton } from "@/ActionButton";
import { getInstalledApps, type ShareApp } from "@/share";

type ShareButtonProps = {
  ref: Ref<HTMLButtonElement>;
  disabled: boolean;
  onShare: (app?: ShareApp) => Promise<void>;
};

/**
 * Renders the button that shares the picture.
 *
 * - finds the installed apps that can receive the picture
 * - on press — copies the link to the picture
 * - if there are apps — shows a menu that copies the link or passes the picture to an app
 */
export function ShareButton({ ref, disabled, onShare }: ShareButtonProps) {
  const [apps, setApps] = useState<ShareApp[]>([]);

  useEffect(() => {
    getInstalledApps().then(setApps, (error) =>
      console.error("Failed to find the installed apps:", error),
    );
  }, []);

  const copyLink = { doneCaption: "Link copied", run: () => onShare() };
  const appItems = apps.map((app) => ({
    name: app.name,
    doneCaption: app.doneCaption,
    run: () => onShare(app),
  }));
  return (
    <ActionButton
      ref={ref}
      caption="Share"
      label="Upload the picture and copy the link"
      Icon={Share2}
      disabled={disabled}
      action={copyLink}
      menu={
        appItems.length > 0
          ? [{ name: "Copy link", ...copyLink }, ...appItems]
          : []
      }
    />
  );
}
