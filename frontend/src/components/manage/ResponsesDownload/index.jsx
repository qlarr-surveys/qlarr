import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  CircularProgress,
  FormControl,
  FormLabel,
  RadioGroup,
  FormControlLabel,
  Radio,
} from "@mui/material";
import { Controller, useForm, useWatch } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { saveAs } from "file-saver";
import FormProvider from "~/components/hook-form";
import { useParams } from "react-router-dom";
import { useService } from "~/hooks/use-service";
import { PROCESSED_ERRORS } from "~/utils/errorsProcessor";
import {
  ALL_STATUSES,
  RangeFields,
  StatusesField,
  rangeAndStatusesSchema,
  responseIndexBounds,
  readSavedOptions,
  writeSavedOptions,
} from "~/components/manage/ResponsesFilterFields";

const DEFAULT_VALUES = {
  range: "all",
  statuses: ALL_STATUSES,
  nameBy: "index",
};

export async function downloadResponseFilesZip(
  surveyService,
  surveyId,
  { range, from, to, statuses, nameBy } = DEFAULT_VALUES
) {
  const { blob, fileName } = await surveyService.downloadResponseFiles(
    surveyId,
    { ...responseIndexBounds({ range, from, to }), statuses, nameBy }
  );
  if (!blob || blob.size === 0) return false;
  saveAs(new File([blob], fileName, { type: "application/zip" }));
  return true;
}

export default function ResponsesDownload({
  open,
  onClose,
  onNoFiles,
  onSizeLimit,
  t,
  currentFrom = 1,
  currentTo = 1,
}) {
  const { surveyId } = useParams();
  const optionsKey = `responses_download_options_${surveyId}`;
  const surveyService = useService("survey");

  const [loading, setLoading] = useState(false);

  const methods = useForm({
    mode: "onChange",
    resolver: yupResolver(yup.object().shape(rangeAndStatusesSchema(t))),
    defaultValues: { ...DEFAULT_VALUES, from: currentFrom, to: currentTo },
  });

  const {
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = methods;
  const statuses = useWatch({ control, name: "statuses" });

  useEffect(() => {
    if (open) {
      reset(
        readSavedOptions(optionsKey, {
          ...DEFAULT_VALUES,
          from: currentFrom,
          to: currentTo,
        })
      );
    }
  }, [open, currentFrom, currentTo, reset, optionsKey]);

  const onSubmit = handleSubmit(async (data) => {
    writeSavedOptions(optionsKey, data);
    setLoading(true);
    try {
      const downloaded = await downloadResponseFilesZip(
        surveyService,
        surveyId,
        data
      );
      if (!downloaded) {
        onNoFiles?.();
        return;
      }
      onClose?.();
    } catch (error) {
      if (error?.name === PROCESSED_ERRORS.SIZE_LIMIT_EXCEEDED.name) {
        onSizeLimit?.();
      }
    } finally {
      setLoading(false);
    }
  });

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("responses.download")}</DialogTitle>

      <FormProvider methods={methods} onSubmit={onSubmit}>
        <DialogContent sx={{ display: "grid", gap: 2 }}>
          <RangeFields control={control} errors={errors} t={t} />
          <StatusesField control={control} t={t} />

          <FormControl>
            <FormLabel>{t("responses.name_files_by")}</FormLabel>
            <Controller
              name="nameBy"
              control={control}
              render={({ field }) => (
                <RadioGroup row {...field}>
                  <FormControlLabel
                    value="index"
                    control={<Radio />}
                    label={t("responses.name_files_by_index")}
                  />
                  <FormControlLabel
                    value="id"
                    control={<Radio />}
                    label={t("responses.name_files_by_id")}
                  />
                </RadioGroup>
              )}
            />
          </FormControl>
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} disabled={loading}>
            {t("action_btn.cancel")}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={loading || !statuses?.length}
            endIcon={
              loading ? <CircularProgress size={20} color="inherit" /> : null
            }
          >
            {t("action_btn.download")}
          </Button>
        </DialogActions>
      </FormProvider>
    </Dialog>
  );
}
