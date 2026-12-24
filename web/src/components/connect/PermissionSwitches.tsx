"use client";

import { Switch } from "@/components/ui/switch";
import {
  describePermission,
  PERMISSION_ORDER,
  type Permission,
  withPermission,
} from "@/lib/permissions";

export function PermissionSwitches({
  asked = PERMISSION_ORDER,
  disabled,
  granted,
  onChange,
}: {
  asked?: Permission[];
  disabled?: boolean;
  granted: Permission[];
  onChange: (granted: Permission[]) => void;
}) {
  return PERMISSION_ORDER.filter((one) => asked.includes(one)).map((one) => {
    const { detail, title } = describePermission(one);
    return (
      <Switch
        checked={granted.includes(one)}
        disabled={disabled}
        hint={detail}
        key={one}
        label={title}
        onCheckedChange={(on) => onChange(withPermission(granted, one, on))}
      />
    );
  });
}
