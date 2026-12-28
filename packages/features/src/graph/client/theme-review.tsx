import type { ModelUse } from "@app/contracts";
import { Button, buttonVariants } from "@app/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { shortDay } from "@app/features/shared/client/format";

type Preview = {
  token: string;
  modelUse: ModelUse;
  themes: { title: string; reason: string; topics: { title: string; startedAt: number }[] }[];
};

export function ThemeReview({ occurrenceId }: { occurrenceId: number }) {
  const client = useQueryClient();
  const url = `/api/graph/series?occurrence=${occurrenceId}`;
  const preview = useMutation({
    mutationFn: () => request<Preview>(url, jsonRequest("PATCH", { action: "preview" })),
    gcTime: 0,
  });
  const apply = useMutation({
    mutationFn: (token: string) => request(url, jsonRequest("PATCH", { action: "apply", token })),
    onSuccess: () => client.invalidateQueries({ queryKey: ["series"] }),
  });
  const result = preview.data;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          preview.reset();
          apply.reset();
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            Review themes
          </Button>
        }
      />
      <DialogContent className="text-sm" contentClassName="gap-4">
        <DialogTitle>Review themes again</DialogTitle>
        <p>
          Find themes will read the dated topics from this series using your current Copilot account
          and allowance. It won’t reread transcripts or change saved themes without approval.
        </p>
        {preview.error && <p role="alert">{preview.error.message}</p>}
        {apply.error && <p role="alert">{apply.error.message}</p>}
        {apply.isSuccess ? (
          <p role="status">Themes updated.</p>
        ) : result ? (
          <>
            <p>
              {result.modelUse.model ?? "Model not recorded"} · {result.modelUse.source}
            </p>
            {!result.themes.length && (
              <p>No recurring theme found. Your saved themes are unchanged.</p>
            )}
            {result.themes.map((theme) => (
              <div key={theme.title} className="grid gap-1 wrap-anywhere">
                <strong>{theme.title}</strong>
                <p>{theme.reason}</p>
                {theme.topics.map((topic) => (
                  <p
                    key={`${topic.startedAt}:${topic.title}`}
                    className="text-xs text-muted-foreground"
                  >
                    {shortDay(topic.startedAt)} · {topic.title}
                  </p>
                ))}
              </div>
            ))}
            {!!result.themes.length && (
              <Button disabled={apply.isPending} onClick={() => apply.mutate(result.token)}>
                Replace saved themes
              </Button>
            )}
          </>
        ) : (
          <Button disabled={preview.isPending} onClick={() => preview.mutate()}>
            {preview.isPending ? "Reviewing…" : "Preview new themes"}
          </Button>
        )}
        <DialogClose disabled={apply.isPending} className={buttonVariants({ variant: "outline" })}>
          {result && !apply.isSuccess ? "Keep previous themes" : "Close"}
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
