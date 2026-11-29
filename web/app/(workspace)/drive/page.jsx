import { Suspense } from "react";
import { DriveScreen } from "../../../components/drive/drive-screen";
export default function DrivePage() {
  return (
    <Suspense>
      <DriveScreen />
    </Suspense>
  );
}
