import { Suspense } from "react";
import { DocumentScreen } from "../../../../components/documents/document-screen";
export default function DocumentPage() {
  return (
    <Suspense>
      <DocumentScreen />
    </Suspense>
  );
}
