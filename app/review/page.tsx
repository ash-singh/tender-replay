import { accessCodeRequired } from "@/lib/replay/review";
import ReviewForm from "./ReviewForm";

// Read the access-code switch at request time, so flipping ACCESS_CODE_REQUIRED needs no rebuild.
export const dynamic = "force-dynamic";

export default function ReviewPage() {
  return <ReviewForm codeRequired={accessCodeRequired()} />;
}
