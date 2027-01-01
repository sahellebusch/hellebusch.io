import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";
import { repository } from "../../../model";
import { choresKeys } from "../model";

export function TodayChoresWidget({ sessionKey }: { sessionKey: string }) {
  const today = useQuery({
    queryKey: choresKeys.today(sessionKey),
    queryFn: () => repository(sessionKey).getChoresToday({}),
  });
  if (!today.data) {
    return <p>{today.isError ? "Couldn’t load chores." : "Loading chores…"}</p>;
  }
  const data = today.data;
  return (
    <section className="today-section">
      <div className="today-section-head">
        <h2>Household</h2>
        <Link to="/chores" className="today-section-link">
          View all chores
        </Link>
      </div>
      <Card className="today-widget" data-domain="chores">
        <CardHeader>
          <div className="today-widget-title">
            <span className="today-widget-icon">
              <ListChecks />
            </span>
            <CardTitle>Chores</CardTitle>
          </div>
          <div className="today-chore-counts">
            {data.overdueCount > 0 && (
              <Badge variant="destructive">{data.overdueCount} overdue</Badge>
            )}
            <span>{data.dueTodayCount} due today</span>
          </div>
        </CardHeader>
        <CardContent>
          {data.items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No chores due today</EmptyTitle>
                <EmptyDescription>
                  Recurring household chores show up here when they are due.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="today-chore-list">
              {data.items.map((chore) => (
                <li key={chore.id}>
                  <span
                    className={`owner-dot ${
                      chore.ownerSeat ? `seat${chore.ownerSeat}` : "open"
                    }`}
                    aria-hidden="true"
                  />
                  <strong>{chore.name}</strong>
                  {chore.bucket === "overdue" ? (
                    <Badge variant="destructive">
                      {chore.overdueDays}{" "}
                      {chore.overdueDays === 1 ? "day" : "days"} overdue
                    </Badge>
                  ) : (
                    <span>Due today</span>
                  )}
                  <span>{chore.ownerName ?? "Unassigned"}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
        <CardFooter className="today-widget-footer">
          <Button variant="outline" render={<Link to="/todos" />}>
            Open to-do list
          </Button>
          <Button render={<Link to="/chores" />}>View chores</Button>
        </CardFooter>
      </Card>
    </section>
  );
}
