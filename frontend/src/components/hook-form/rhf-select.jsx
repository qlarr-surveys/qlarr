import PropTypes from "prop-types";
import { Controller, useFormContext } from "react-hook-form";

import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import InputLabel from "@mui/material/InputLabel";
import FormControl from "@mui/material/FormControl";
import FormHelperText from "@mui/material/FormHelperText";
import React from "react";

// ----------------------------------------------------------------------

export function RHFSelect({
  name,
  native,
  maxHeight = 220,
  helperText,
  children,
  PaperPropsSx,
  label,
  onChange,
  value,
  backgroundColor,
  ...other
}) {
  const context = useFormContext();
  if (!context) {
    return (
      <FormControl fullWidth {...other}>
        <InputLabel>{label}</InputLabel>
        <Select
          value={value ?? ""}
          sx={{
            backgroundColor,
            borderRadius: "12px",
            "& .MuiOutlinedInput-notchedOutline": {
              border: "1px solid #d7d7d7",
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              border: "1px solid #181735",
            },
            "&:hover .MuiOutlinedInput-notchedOutline": {
              borderColor: "#181735",
            },
            "& .MuiOutlinedInput-input": {
              padding: ".5rem",
            },
          }}
          onChange={onChange}
          label={label}
        >
          {React.Children.map(children, (child, index) => (
            <MenuItem key={index} value={child.props.value}>
              {child.props.children}
            </MenuItem>
          ))}
        </Select>
        <FormHelperText>{helperText}</FormHelperText>
      </FormControl>
    );
  }

  const { control } = context;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <FormControl fullWidth {...field}>
          <InputLabel>{label}</InputLabel>
          <Select
            {...field}
            sx={{
              borderRadius: "12px",
              "& .MuiOutlinedInput-notchedOutline": {
                border: "1px solid #d7d7d7",
              },
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                border: "1px solid #181735",
              },
              "&:hover .MuiOutlinedInput-notchedOutline": {
                borderColor: "#181735",
              },
              "& .MuiOutlinedInput-input": {
                padding: ".5rem",
              },
            }}
            error={!!error}
            label={label}
            {...other}
          >
            {React.Children.map(children, (child, index) => (
              <MenuItem key={index} value={child.props.value}>
                {child.props.children}
              </MenuItem>
            ))}
          </Select>
          <FormHelperText>{helperText}</FormHelperText>
        </FormControl>
      )}
    />
  );
}

RHFSelect.propTypes = {
  PaperPropsSx: PropTypes.object,
  children: PropTypes.node,
  helperText: PropTypes.object,
  maxHeight: PropTypes.number,
  name: PropTypes.string,
  native: PropTypes.bool,
};
