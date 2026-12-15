"use client";

import { useEffect, useState } from "react";
import {
  multtaeAt,
  type MulttaeCondition,
} from "@/adventure/data/v2/multtae";

// 지금 물때. 물때가 바뀌는 순간에만 다시 그린다(같은 물때면 같은 객체라 상태가 그대로다).
export function useCurrentMulttae(): MulttaeCondition {
  const [condition, setCondition] = useState(
    () => multtaeAt(Date.now()).condition,
  );
  useEffect(() => {
    const id = setInterval(
      () => setCondition(multtaeAt(Date.now()).condition),
      1000,
    );
    return () => clearInterval(id);
  }, []);
  return condition;
}
