"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useHasPermission } from "@/lib/use-permissions";
import { OverviewPanel } from "@/components/knowledge/overview-panel";
import { CollectionsPanel } from "@/components/knowledge/collections-panel";
import { SourcesPanel } from "@/components/knowledge/sources-panel";
import { WebApprovalsPanel } from "@/components/knowledge/web-approvals-panel";
import { FeedbackPanel } from "@/components/knowledge/feedback-panel";
import { SearchPreviewPanel } from "@/components/knowledge/search-preview-panel";
import {
  KnowledgeHeader,
  KnowledgeHowItWorks,
} from "@/components/knowledge/knowledge-intro";

type SectionId =
  "overview" | "collections" | "sources" | "web" | "feedback" | "search";

const ALL_SECTIONS: { id: SectionId; title: string; description: string }[] = [
  {
    id: "overview",
    title: "Overview",
    description:
      "Source counts, processing/review status, and what needs attention.",
  },
  {
    id: "collections",
    title: "Collections",
    description: "The 6 governed collections documents can be organized under.",
  },
  {
    id: "sources",
    title: "Sources",
    description: "Upload, review, publish, and manage uploaded documents.",
  },
  {
    id: "web",
    title: "Approved Web Sources",
    description:
      "URLs/domains the AI pipeline is allowed to fetch and ingest from.",
  },
  {
    id: "feedback",
    title: "Answer Feedback",
    description:
      "Feedback submitted on AI answers, routed to knowledge owners.",
  },
  {
    id: "search",
    title: "Search Preview",
    description: "See exactly what evidence a query would retrieve right now.",
  },
];

const VALID = new Set<SectionId>(ALL_SECTIONS.map((s) => s.id));

function parseTab(raw: string | null): SectionId {
  if (raw && VALID.has(raw as SectionId)) return raw as SectionId;
  return "overview";
}

export default function KnowledgePage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [activeId, setActiveId] = useState<SectionId>(() =>
    parseTab(searchParams.get("tab")),
  );

  useEffect(() => {
    setActiveId(parseTab(searchParams.get("tab")));
  }, [searchParams]);

  const canRead = useHasPermission("kb:read");
  const canUseAi = useHasPermission("ai:use");
  const canWebManage = useHasPermission("kb:web_manage");
  const canWebIngest = useHasPermission("kb:web_ingest");

  // Sections are hidden (not merely disabled) when the caller lacks the
  // bare minimum permission to see anything useful there — the API's own
  // PermissionsGuard is still the real enforcement; this only avoids
  // showing a tab that would just immediately 403.
  const sections = useMemo(
    () =>
      ALL_SECTIONS.filter((s) => {
        if (s.id === "web") return canWebManage || canWebIngest;
        if (s.id === "feedback" || s.id === "search") return canUseAi;
        return canRead;
      }),
    [canRead, canUseAi, canWebManage, canWebIngest],
  );

  const selectSection = useCallback(
    (id: SectionId) => {
      setActiveId(id);
      const params = new URLSearchParams(searchParams.toString());
      if (id === "overview") params.delete("tab");
      else params.set("tab", id);
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  if (!canRead) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <h1 className="font-serif text-3xl tracking-tight text-ink">
          Knowledge Base
        </h1>
        <p className="mt-3 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm">
          You don&apos;t have permission to view the knowledge base.
        </p>
      </div>
    );
  }

  const effectiveId = sections.some((s) => s.id === activeId)
    ? activeId
    : (sections[0]?.id ?? "overview");

  return (
    <div className="mx-auto w-full max-w-7xl">
      <KnowledgeHeader />
      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:gap-8">
        <aside className="w-full shrink-0 lg:w-64">
          <nav
            className="flex flex-col gap-1"
            aria-label="Knowledge base sections"
          >
            {sections.map((section) => {
              const selected = section.id === effectiveId;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => selectSection(section.id)}
                  className={`rounded-2xl px-3.5 py-3 text-left transition ${
                    selected
                      ? "bg-accent-soft/80 shadow-[var(--card-shadow)]"
                      : "hover:bg-info-soft"
                  }`}
                >
                  <p
                    className={`text-sm font-semibold ${selected ? "text-accent" : "text-ink"}`}
                  >
                    {section.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {section.description}
                  </p>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          {effectiveId === "overview" ? (
            <>
              <KnowledgeHowItWorks />
              <OverviewPanel />
            </>
          ) : effectiveId === "collections" ? (
            <CollectionsPanel />
          ) : effectiveId === "sources" ? (
            <SourcesPanel />
          ) : effectiveId === "web" ? (
            <WebApprovalsPanel />
          ) : effectiveId === "feedback" ? (
            <FeedbackPanel />
          ) : (
            <SearchPreviewPanel />
          )}
        </div>
      </div>
    </div>
  );
}
