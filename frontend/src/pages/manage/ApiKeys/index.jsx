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
import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import ConfirmActionModal from "~/components/common/ConfirmActionModal";
import { useService } from "~/hooks/use-service";
import styles from "./ApiKeys.module.css";

// Throwaway prototype: English-only strings.
const formatDate = (value) => (value ? new Date(value).toLocaleString() : "—");

function ApiKeys() {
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
          <Typography variant="h4">API keys</Typography>
          <Typography variant="body2" color="text.secondary">
            Keys give read access to responses through the public API (Zapier,
            Make, n8n, Databricks, scripts).
          </Typography>
        </Box>
        <Button variant="contained" onClick={openCreate}>
          Create key
        </Button>
      </Box>

      <Table>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Key</TableCell>
            <TableCell>Surveys</TableCell>
            <TableCell>Created</TableCell>
            <TableCell>Last used</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {keys.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} align="center">
                No API keys yet.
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
                  : "All surveys"}
              </TableCell>
              <TableCell>{formatDate(key.createdAt)}</TableCell>
              <TableCell>{formatDate(key.lastUsedAt)}</TableCell>
              <TableCell align="right">
                <IconButton aria-label="Revoke" onClick={() => setToRevoke(key)}>
                  <DeleteOutline />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Create API key</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Name"
            placeholder="e.g. Zapier"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <RadioGroup
            value={allSurveys ? "all" : "some"}
            onChange={(e) => setAllSurveys(e.target.value === "all")}
            sx={{ mt: 1 }}
          >
            <FormControlLabel value="all" control={<Radio />} label="All surveys" />
            <FormControlLabel value="some" control={<Radio />} label="Only these surveys" />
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
                <TextField {...params} placeholder="Choose surveys" />
              )}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!canCreate} onClick={create}>
            Create
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!createdKey} onClose={() => setCreatedKey(null)} fullWidth maxWidth="sm">
        <DialogTitle>Your new API key</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            Copy it now. It won't be shown again.
          </Alert>
          <Box className={styles.keyBox}>
            <code>{createdKey}</code>
            <IconButton
              aria-label="Copy"
              onClick={() => navigator.clipboard.writeText(createdKey)}
            >
              <ContentCopy fontSize="small" />
            </IconButton>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setCreatedKey(null)}>
            Done
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmActionModal
        open={!!toRevoke}
        onClose={() => setToRevoke(null)}
        onConfirm={revoke}
        title="Revoke API key"
        description={`Revoke "${toRevoke?.name}"? Anything using it stops working, and its webhooks are removed.`}
        cancelLabel="Cancel"
        confirmLabel="Revoke"
      />
    </Box>
  );
}

export default ApiKeys;
