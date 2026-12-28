import type { Occurrence } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { MicIcon, PlusIcon } from "@app/ui/components/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { LinkButton } from "@app/features/shared/client/link-button";
import { useSay } from "@app/features/captions/client/thought-composer";
import { ImportTranscript } from "@app/features/captions/client/import-transcript";

export function NewItem({ open }: { open: (id: number) => void }) {
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: () => request<Occurrence>("/api/meetings/item", jsonRequest("POST", {})),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: ["library"] });
      void client.invalidateQueries({ queryKey: ["meetings"] });
      open(id);
    },
  });
  return (
    <>
      <Button variant="outline" disabled={create.isPending} onClick={() => create.mutate()}>
        <PlusIcon /> New item
      </Button>
      <ImportTranscript open={open} />
      {create.error && (
        <p role="alert" className="text-sm text-destructive">
          {create.error.message}
        </p>
      )}
    </>
  );
}

export function EmptyItem({
  id,
  record,
}: {
  id: number;
  record: ReactElement<Record<string, unknown>>;
}) {
  const say = useSay();
  return (
    <div className="grid h-full content-center justify-items-center gap-3 overflow-y-auto p-6 text-center [scrollbar-gutter:stable]">
      <h2 className="text-xl font-semibold tracking-tight">Start now or come back later</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        This item is saved in your workspace. Give it a name above, then choose how to begin.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <LinkButton variant="default" link={record}>
          Record a meeting
        </LinkButton>
        <Button
          variant="outline"
          disabled={say.isPending}
          onClick={() => say.mutate({ emptyId: id })}
        >
          <MicIcon /> Think aloud
        </Button>
        <ImportTranscript emptyId={id} />
      </div>
      {say.error && (
        <p role="alert" className="text-sm text-destructive">
          {say.error.message}
        </p>
      )}
    </div>
  );
}
