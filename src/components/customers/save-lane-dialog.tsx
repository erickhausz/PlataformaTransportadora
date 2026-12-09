"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { saveLaneFromAnalyzer } from "@/server/actions/customers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/forms/field";
import { WeekdayPicker } from "./weekday-picker";

const NEW = "__new";

type LaneRoute = Omit<Parameters<typeof saveLaneFromAnalyzer>[0], "customerId" | "newCustomerName" | "name" | "weekdays" | "pickupTime">;

/** Guarda a rota da calculadora como rota fixa de um cliente, com os dias em que se repete. */
export function SaveLaneDialog({
  customers,
  defaultCustomerId,
  defaultCustomerName,
  defaultWeekday,
  route,
  onClose,
  onSaved,
}: {
  customers: { id: string; name: string }[];
  defaultCustomerId: string | null;
  defaultCustomerName: string;
  defaultWeekday: number;
  route: LaneRoute;
  onClose: () => void;
  onSaved: (laneId: string, customerId: string) => void;
}) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const [pending, start] = useTransition();
  const [customer, setCustomer] = useState(defaultCustomerId ?? (customers.length ? customers[0].id : NEW));
  const [newName, setNewName] = useState(defaultCustomerName);
  const [name, setName] = useState("");
  const [days, setDays] = useState([defaultWeekday]);
  const [time, setTime] = useState("");

  const save = () =>
    start(async () => {
      const res = await saveLaneFromAnalyzer({
        ...route,
        customerId: customer === NEW ? null : customer,
        newCustomerName: customer === NEW ? newName.trim() || null : null,
        name: name.trim() || null,
        weekdays: days,
        pickupTime: time || null,
      });
      if (!res.ok) {
        toast.error(tAll(res.error as never));
        return;
      }
      toast.success(t("laneSaved"));
      onSaved(res.data!.id, res.data!.customerId);
      onClose();
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("saveLaneTitle")}</DialogTitle>
          <DialogDescription>
            {route.originLabel} → {route.destinationLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field name="lane-customer" label={t("customer")}>
            <Select value={customer} onValueChange={setCustomer}>
              <SelectTrigger id="lane-customer" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
                <SelectItem value={NEW}>{t("newCustomerOption")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {customer === NEW && (
            <Field name="lane-new-customer" label={t("name")}>
              <Input id="lane-new-customer" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Field name="lane-name" label={t("laneName")}>
              <Input id="lane-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("laneNamePlaceholder")} />
            </Field>
            <Field name="lane-time" label={t("pickupTime")}>
              <Input id="lane-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-1.5">
            <Label>{t("weekdays")}</Label>
            <WeekdayPicker value={days} onChange={setDays} />
            <p className="text-xs text-muted-foreground">{t("weekdaysHint")}</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={save} disabled={pending || (customer === NEW && !newName.trim())}>
            {pending && <Loader2 className="animate-spin" />}
            {tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
