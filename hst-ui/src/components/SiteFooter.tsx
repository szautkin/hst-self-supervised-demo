import { Github } from "lucide-react";
import {
  cadcLabel,
  cadcUrl,
  canfarLabel,
  canfarUrl,
  copyrightNotice,
  dataAttributionAck,
  dataAttributionLead,
  demoGithubUrl,
  footerBlurb,
  githubDemoLabel,
  githubPaperLabel,
  paperAuthors,
  paperModelGithubUrl,
  paperTitle,
  paperYear,
} from "@/brand";
import { ShareBar } from "@/components/ShareBar";
import { Button } from "@/components/ui/button";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border/80 bg-card/60">
      <div className="mx-auto grid w-full max-w-7xl gap-5 p-3 sm:p-4 md:grid-cols-[1fr_auto] md:gap-8 lg:p-5">
        <div className="space-y-3 text-sm text-muted-foreground">
          <p className="m-0 max-w-3xl leading-relaxed text-foreground/90">{footerBlurb}</p>
          <p className="m-0 max-w-3xl leading-relaxed">
            {paperAuthors} ({paperYear}).{" "}
            <a
              href={paperModelGithubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              <cite className="not-italic">{paperTitle}</cite>
            </a>
            .
          </p>
          <p className="m-0 max-w-3xl leading-relaxed">
            {dataAttributionLead}{" "}
            <a
              href={canfarUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {canfarLabel}
            </a>
            {" · "}
            <a
              href={cadcUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {cadcLabel}
            </a>
            .
          </p>
          <p className="m-0 max-w-3xl text-xs leading-relaxed text-muted-foreground">
            {dataAttributionAck}{" "}
            <a
              href={canfarUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              canfar.net
            </a>
          </p>
          <p className="m-0 text-xs text-muted-foreground">{copyrightNotice}</p>
        </div>

        <div className="flex flex-col items-center gap-3 text-center md:items-end md:text-right">
          <div className="flex flex-wrap items-center justify-center gap-1.5 md:justify-end">
            <Button type="button" variant="outline" size="icon" className="size-10" asChild>
              <a
                href={paperModelGithubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={githubPaperLabel}
                title={githubPaperLabel}
              >
                <Github className="size-4" />
              </a>
            </Button>
            <Button type="button" variant="outline" size="icon" className="size-10" asChild>
              <a
                href={demoGithubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={githubDemoLabel}
                title={githubDemoLabel}
              >
                <Github className="size-4" />
              </a>
            </Button>
            <ShareBar />
          </div>
          <p className="m-0 text-xs text-muted-foreground">
            {githubPaperLabel} · {githubDemoLabel}
          </p>
        </div>
      </div>
    </footer>
  );
}
