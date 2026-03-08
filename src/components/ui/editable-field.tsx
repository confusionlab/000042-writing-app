import * as React from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type EditableFieldBaseProps = {
  baseClassName?: string;
  baseStyle?: React.CSSProperties;
  className?: string;
  style?: React.CSSProperties;
};

type SingleLineEditableFieldProps = EditableFieldBaseProps &
  React.ComponentProps<typeof Input> & {
    multiline?: false;
  };

type MultiLineEditableFieldProps = EditableFieldBaseProps &
  React.ComponentProps<typeof Textarea> & {
    multiline: true;
  };

export function EditableField(props: SingleLineEditableFieldProps | MultiLineEditableFieldProps) {
  const { baseClassName, baseStyle, className, style } = props;
  const mergedClassName = cn(baseClassName, className);
  const mergedStyle = { ...baseStyle, ...style };

  if (props.multiline) {
    const textareaProps = {
      ...props,
    } as Partial<MultiLineEditableFieldProps>;
    delete textareaProps.baseClassName;
    delete textareaProps.baseStyle;
    delete textareaProps.className;
    delete textareaProps.style;
    delete textareaProps.multiline;

    return (
      <Textarea
        {...(textareaProps as React.ComponentProps<typeof Textarea>)}
        className={mergedClassName}
        style={mergedStyle}
      />
    );
  }

  const inputProps = {
    ...props,
  } as Partial<SingleLineEditableFieldProps>;
  delete inputProps.baseClassName;
  delete inputProps.baseStyle;
  delete inputProps.className;
  delete inputProps.style;

  return (
    <Input
      {...(inputProps as React.ComponentProps<typeof Input>)}
      className={mergedClassName}
      style={mergedStyle}
    />
  );
}
