import { useEffect, useRef } from "react";
import type { Preview } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import {
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@house/ui/components/dialog";
import { FieldError } from "@house/ui/components/field";
import { RecipeCard } from "../../kitchen/view/recipe-card";

export function PreviewCard({
  preview,
  busy,
  onConfirm,
  onCancel,
  onBack,
  error,
  inDialog = false,
}: {
  preview: Preview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onBack?: () => void;
  error?: string;
  inDialog?: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (inDialog) {
      headingRef.current?.focus();
    }
  }, [inDialog]);

  if (inDialog) {
    return (
      <>
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle
              ref={headingRef}
              tabIndex={-1}
              className="outline-none"
            >
              {preview.title}
            </DialogTitle>
            <Badge variant="secondary">Review</Badge>
          </div>
          <DialogDescription>
            Nothing is saved until you confirm this change.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          {error && <FieldError className="text-left">{error}</FieldError>}
          {preview.recipe ? <RecipeCard recipe={preview.recipe} /> : null}
          <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-4 py-1">
            {preview.changes.map((change) => (
              <div
                key={change.label}
                className="flex flex-col gap-0.5 py-3 text-sm"
              >
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {change.label}
                </dt>
                <dd className="text-foreground">
                  {change.before ? (
                    <>
                      <span className="text-muted-foreground">
                        {change.before}
                      </span>
                      {" → "}
                      <strong className="font-medium">{change.after}</strong>
                    </>
                  ) : (
                    <strong className="font-medium">{change.after}</strong>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </DialogBody>
        <DialogFooter>
          {onBack && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={onBack}
              className="mr-auto"
            >
              Back
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button type="button" disabled={busy} onClick={onConfirm}>
            Confirm change
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{preview.title}</CardTitle>
          <Badge variant="secondary">Preview</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {preview.recipe ? <RecipeCard recipe={preview.recipe} /> : null}
        {preview.changes.map((change) => (
          <p key={change.label}>
            <strong>{change.label}</strong>:{" "}
            {change.before
              ? `${change.before} → ${change.after}`
              : change.after}
          </p>
        ))}
      </CardContent>
      <CardFooter>
        <Button disabled={busy} onClick={onConfirm}>
          Confirm change
        </Button>
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </CardFooter>
    </Card>
  );
}
