import { useMemo } from "react";
import Badge from "../../../../components/atoms/Badge";
import Button from "../../../../components/atoms/Button";
import Icon from "../../../../components/atoms/Icon";
import { useT } from "../../../../i18n";
import { describeCondition, type FilterCondition } from "../../lib/filters";
import type { Schema } from "../../lib/schema";
import messages from "../../messages";

export interface CrudFilterButtonProps {
  /** How many conditions are applied - shown as a badge when any. */
  count: number;
  onClick: () => void;
}

/** "Filter" (+ how many are on) - opens `CrudFilterModal`. */
export function CrudFilterButton({ count, onClick }: CrudFilterButtonProps) {
  const t = useT(messages);
  return (
    <Button type="button" variant="secondary" outline className="flex-shrink-0 text-nowrap" onClick={onClick}>
      <Icon name="filter" />
      {t("filter")}
      {count > 0 && (
        <Badge color="primary" light={false} className="ms-1">
          {count}
        </Badge>
      )}
    </Button>
  );
}

export interface CrudFilterChipsProps {
  schema: Schema;
  conditions: FilterCondition[];
  /** The conditions after a chip's ✕ (one fewer) or "Clear" (none). */
  onChange: (next: FilterCondition[]) => void;
}

/** The applied conditions as removable chips (`describeCondition`), plus "Clear" - nothing at all when none are applied. */
export function CrudFilterChips({ schema, conditions, onChange }: CrudFilterChipsProps) {
  const fieldsByName = useMemo(() => new Map(schema.fields.map((field) => [field.name, field])), [schema]);
  const t = useT(messages);
  if (conditions.length === 0) return null;
  return (
    <div className="d-flex flex-wrap align-items-center gap-2 px-3 py-2 border-bottom">
      {conditions.map((condition, index) => {
        const field = fieldsByName.get(condition.field);
        if (!field) return null;
        const text = describeCondition(field, condition, t.locale);
        return (
          <Badge key={index} className="d-inline-flex align-items-center gap-1">
            {text}
            <button
              type="button"
              className="btn-close ms-1"
              style={{ width: "0.5rem", height: "0.5rem" }}
              aria-label={t("removeFilter", { text })}
              onClick={() => onChange(conditions.filter((_, i) => i !== index))}
            />
          </Badge>
        );
      })}
      <Button type="button" variant="link" className="p-0" onClick={() => onChange([])}>
        {t("clear")}
      </Button>
    </div>
  );
}
