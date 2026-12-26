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

export function PreviewCard({
  preview,
  busy,
  onConfirm,
  onCancel,
}: {
  preview: Preview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{preview.title}</CardTitle>
        <Badge variant="secondary">Preview</Badge>
      </CardHeader>
      <CardContent>
        {preview.changes.map((change) => (
          <p key={change.label}>
            <strong>{change.label}</strong>: {change.before} → {change.after}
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
