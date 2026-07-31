import {
  demoBadgeLabel,
  headerTagline,
  logoPublicPath,
  productName,
  shortTitle,
} from "@/brand";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";

export function SiteHeader() {
  return (
    <header className="border-b border-border/80 bg-card/70 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 p-3 sm:p-4 md:flex-row md:items-start md:justify-between lg:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <img
            src={logoPublicPath}
            alt={productName}
            width={48}
            height={48}
            className="size-11 shrink-0 sm:size-12"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 text-xl font-bold tracking-tight text-foreground sm:text-2xl md:text-3xl">
                {shortTitle}
              </h1>
              <Badge variant="secondary">{demoBadgeLabel}</Badge>
            </div>
            <p className="mt-1.5 max-w-3xl text-sm leading-snug text-muted-foreground">
              {headerTagline}
            </p>
          </div>
          <div className="ml-auto shrink-0 md:hidden">
            <ThemeToggle />
          </div>
        </div>
        <div className="hidden shrink-0 md:block">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
