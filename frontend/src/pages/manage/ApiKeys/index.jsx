import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  FormControlLabel,
  Radio,
  RadioGroup,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import ConfirmActionModal from "~/components/common/ConfirmActionModal";
import { useService } from "~/hooks/use-service";
import { NAMESPACES } from "~/hooks/useNamespaceLoader";
import styles from "./ApiKeys.module.css";

const formatDate = (value) => (value ? new Date(value).toLocaleString() : "—");

function ApiKeys() {
  const { t } = useTranslation(NAMESPACES.MANAGE);
  const service = useService("apiKey");
  const [keys, setKeys] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [allSurveys, setAllSurveys] = useState(true);
  const [surveys, setSurveys] = useState([]);
  const [selectedSurveys, setSelectedSurveys] = useState([]);
  const [createdKey, setCreatedKey] = useState(null);
  const [toRevoke, setToRevoke] = useState(null);

  const load = useCallback(() => {
    service.listKeys().then(setKeys).catch(() => {});
  }, []);

  useEffect(load, [load]);

  const openCreate = () => {
    setName("");
    setAllSurveys(true);
    setSelectedSurveys([]);
    setCreateOpen(true);
    service.listSurveys().then(setSurveys).catch(() => {});
  };

  const canCreate = name.trim() && (allSurveys || selectedSurveys.length > 0);

  const create = () => {
    service
      .createKey(
        name.trim(),
        allSurveys ? [] : selectedSurveys.map((s) => s.id)
      )
      .then((created) => {
        setCreateOpen(false);
        setCreatedKey(created.key);
        load();
      })
      .catch(() => {});
  };

  const revoke = () => {
    service
      .revokeKey(toRevoke.id)
      .then(() => {
        setToRevoke(null);
        load();
      })
      .catch(() => {});
  };

  return (
    <Box className={styles.mainContainer}>
      <Box className={styles.header}>
        <Box>
          <Typography variant="h4">{t("api_keys.title")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("api_keys.description")}
          </Typography>
        </Box>
        <Button variant="contained" onClick={openCreate}>
          {t("api_keys.create_key")}
        </Button>
      </Box>

      <Table>
        <TableHead>
          <TableRow>
            <TableCell>{t("api_keys.name")}</TableCell>
            <TableCell>{t("api_keys.key")}</TableCell>
            <TableCell>{t("api_keys.surveys")}</TableCell>
            <TableCell>{t("api_keys.created")}</TableCell>
            <TableCell>{t("api_keys.last_used")}</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {keys.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} align="center">
                {t("api_keys.empty")}
              </TableCell>
            </TableRow>
          )}
          {keys.map((key) => (
            <TableRow key={key.id}>
              <TableCell>{key.name}</TableCell>
              <TableCell className={styles.prefix}>{key.prefix}…</TableCell>
              <TableCell>
                {key.surveys
                  ? key.surveys.map((s) => s.name).join(", ") || "—"
                  : t("api_keys.all_surveys")}
              </TableCell>
              <TableCell>{formatDate(key.createdAt)}</TableCell>
              <TableCell>{formatDate(key.lastUsedAt)}</TableCell>
              <TableCell align="right">
                <IconButton aria-label={t("api_keys.revoke")} onClick={() => setToRevoke(key)}>
                  <DeleteOutline />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t("api_keys.create_title")}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={t("api_keys.name")}
            placeholder={t("api_keys.name_placeholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <RadioGroup
            value={allSurveys ? "all" : "some"}
            onChange={(e) => setAllSurveys(e.target.value === "all")}
            sx={{ mt: 1 }}
          >
            <FormControlLabel value="all" control={<Radio />} label={t("api_keys.all_surveys")} />
            <FormControlLabel value="some" control={<Radio />} label={t("api_keys.only_these")} />
          </RadioGroup>
          {!allSurveys && (
            <Autocomplete
              multiple
              options={surveys}
              value={selectedSurveys}
              onChange={(_e, value) => setSelectedSurveys(value)}
              getOptionLabel={(s) => s.name}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              renderInput={(params) => (
                <TextField {...params} placeholder={t("api_keys.choose_surveys")} />
              )}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>
            {t("api_keys.cancel")}
          </Button>
          <Button variant="contained" disabled={!canCreate} onClick={create}>
            {t("api_keys.create")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!createdKey} onClose={() => setCreatedKey(null)} fullWidth maxWidth="sm">
        <DialogTitle>{t("api_keys.new_key_title")}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t("api_keys.copy_warning")}
          </Alert>
          <Box className={styles.keyBox}>
            <code>{createdKey}</code>
            <IconButton
              aria-label={t("api_keys.copy")}
              onClick={() => navigator.clipboard.writeText(createdKey)}
            >
              <ContentCopy fontSize="small" />
            </IconButton>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setCreatedKey(null)}>
            {t("api_keys.done")}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmActionModal
        open={!!toRevoke}
        onClose={() => setToRevoke(null)}
        onConfirm={revoke}
        title={t("api_keys.revoke_title")}
        description={t("api_keys.revoke_description", { name: toRevoke?.name })}
        cancelLabel={t("api_keys.cancel")}
        confirmLabel={t("api_keys.revoke")}
      />
    </Box>
  );
}

export default ApiKeys;
