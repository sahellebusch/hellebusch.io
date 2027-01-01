import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

export function KitchenBackLink() {
  return (
    <Link to="/kitchen" className="kitchen-back">
      <ChevronLeft />
      Kitchen
    </Link>
  );
}
