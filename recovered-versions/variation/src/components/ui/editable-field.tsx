import * as React from "react";

import {
  createStructuredHistoryTarget,
  getTrackedHistoryAttributes,
} from "@/lib/workspace/history-targets";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type EditableFieldBaseProps = {
  baseClassName?: string;
  baseStyle?: React.CSSProperties;
  className?: string;
  historyTarget?: string;
  navigationId?: string;
  navigationRole?: string;
  style?: React.CSSProperties;
};

type EditableFieldChangeEvent = {
  target: {
    value: string;
  };
};

type SingleLineEditableFieldProps = EditableFieldBaseProps & {
  autoFocus?: boolean;
  multiline?: false;
  onBlur?: React.FocusEventHandler<HTMLDivElement>;
  onChange?: (event: EditableFieldChangeEvent) => void;
  onFocus?: React.FocusEventHandler<HTMLDivElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  placeholder?: string;
  spellCheck?: boolean;
  value?: string;
};

type MultiLineEditableFieldProps = EditableFieldBaseProps &
  React.ComponentProps<typeof Textarea> & {
    multiline: true;
  };

function SingleLineEditableField({
  autoFocus,
  baseClassName,
  baseStyle,
  className,
  historyTarget,
  navigationId,
  navigationRole,
  onBlur,
  onChange,
  onFocus,
  onKeyDown,
  placeholder,
  spellCheck = true,
  style,
  value = "",
}: SingleLineEditableFieldProps) {
  const mergedClassName = cn(baseClassName, className);
  const mergedStyle = { ...baseStyle, ...style };
  const singleLineRef = React.useRef<HTMLDivElement | null>(null);
  const resolvedHistoryTarget = historyTarget ?? createStructuredHistoryTarget(navigationRole, navigationId);

  React.useEffect(() => {
    if (!singleLineRef.current) {
      return;
    }

    if (singleLineRef.current.textContent !== value) {
      singleLineRef.current.textContent = value;
    }
  }, [value]);

  React.useEffect(() => {
    if (!autoFocus || !singleLineRef.current) {
      return;
    }

    singleLineRef.current.focus();
  }, [autoFocus]);

  return (
    <div
      ref={singleLineRef}
      className={cn("editable-singleline-field w-full outline-none", mergedClassName)}
      contentEditable
      data-editor-id={navigationId}
      data-editor-block={navigationRole}
      data-placeholder={placeholder}
      {...getTrackedHistoryAttributes(resolvedHistoryTarget)}
      onBlur={onBlur}
      onFocus={onFocus}
      onInput={(event) =>
        onChange?.({
          target: {
            value: event.currentTarget.textContent?.replace(/\n/g, " ") ?? "",
          },
        })
      }
      onKeyDown={onKeyDown}
      role="textbox"
      spellCheck={spellCheck}
      style={mergedStyle}
      suppressContentEditableWarning
    />
  );
}

export function EditableField(props: SingleLineEditableFieldProps | MultiLineEditableFieldProps) {
  const { baseClassName, baseStyle, className, historyTarget, navigationId, navigationRole, style } = props;
  const mergedClassName = cn(baseClassName, className);
  const mergedStyle = { ...baseStyle, ...style };
  const resolvedHistoryTarget = historyTarget ?? createStructuredHistoryTarget(navigationRole, navigationId);

  if (props.multiline) {
    const textareaProps = {
      ...props,
    } as Partial<MultiLineEditableFieldProps>;
    delete textareaProps.baseClassName;
    delete textareaProps.baseStyle;
    delete textareaProps.className;
    delete textareaProps.historyTarget;
    delete textareaProps.navigationId;
    delete textareaProps.navigationRole;
    delete textareaProps.style;
    delete textareaProps.multiline;

    return (
      <Textarea
        {...(textareaProps as React.ComponentProps<typeof Textarea>)}
        className={mergedClassName}
        data-editor-id={navigationId}
        data-editor-block={navigationRole}
        {...getTrackedHistoryAttributes(resolvedHistoryTarget)}
        style={mergedStyle}
      />
    );
  }

  return <SingleLineEditableField {...props} />;
}
