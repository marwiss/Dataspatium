# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# Dataspatium R helpers, sourced into every R session. User documentation (Swedish): presets/help/sv/r-guide.md.
#
# Datasets are exchanged with the app as SQLite files in /data (see presets/help/sv/format.md for the schema):
#   dm_list()            datasets available in this session
#   dm_read("Namn")      read a dataset as a data.frame with restored types
#   dm_write(df, "Namn") hand a data.frame back to the app as a new dataset
#   theme_dataspatium()     ggplot2 theme and palette shared with the rest of the app
# Code comments are in English; messages shown to the user follow the app's language (dm_setup(lang)).

.dataspatium <- new.env(parent = emptyenv())
.dataspatium$data_dir <- "/data"
.dataspatium$out_dir <- "/data/out"
.dataspatium$plots <- list()
.dataspatium$palette <- c("#0072B2", "#E69F00", "#009E73", "#D55E00", "#56B4E9", "#CC79A7", "#F0E442", "#7F7F7F")
.dataspatium$lang <- "sv"

# ---- user-facing messages in Swedish and English -------------------------

.dataspatium$messages <- list(
  sv = c(
    list.empty = "Inga datamängder är tillgängliga i R-sessionen ännu. Importera i läget Inhämta.",
    find.none = "Inga datamängder finns i R-sessionen. Kör dm_list() för att se vad som finns.",
    find.many = "Flera datamängder matchar \"%s\": %s",
    find.missing = "Hittar ingen datamängd som heter \"%s\". Kör dm_list() för att se vad som finns.",
    read.notmirrored = "Datamängden \"%s\" är inte speglad till R ännu. Prova igen om en stund.",
    read.waiting = "Steg i Rita som inte är godkända och inte finns med här: %d.",
    write.df = "dm_write() behöver en data.frame.",
    write.nocols = "Datamängden saknar kolumner.",
    write.sent = "Datamängden \"%s\" skickas till appen (%d rader, %d kolumner).",
    write.log = "Skapad med dm_write() i R",
    plot.gone = "Diagrammet finns inte längre i R-sessionen.",
    labels.named = "Värdeetiketterna ska vara en namngiven vektor, till exempel c(\"Man\" = 1, \"Kvinna\" = 2).",
    step.nofunction = "Koden måste vara en funktion: function(df) { ... }.",
    step.notframe = "Funktionen måste returnera en data.frame.",
    run.none = "Appens kommandon nås bara från kod som du kör själv: i konsolen, i en anteckningsbok eller som ett sparat skript. En funktion från en tidigare körning når dem när koden nämner dm_run().",
    run.args = "Ge kommandots argument med namn, till exempel dm_run(\"read_rows\", dataset = \"Namn\", limit = 10).",
    run.changed = "Uttrycket bad om något annat när det kördes om efter ett kommando. Lägg kommandot på en egen rad och spara svaret i en variabel."
  ),
  en = c(
    list.empty = "No datasets are available in the R session yet. Import one in Import.",
    find.none = "There are no datasets in the R session. Run dm_list() to see what exists.",
    find.many = "Several datasets match \"%s\": %s",
    find.missing = "No dataset called \"%s\" was found. Run dm_list() to see what exists.",
    read.notmirrored = "The dataset \"%s\" has not been mirrored to R yet. Try again in a moment.",
    read.waiting = "Steps in Draw that are not approved and not in this: %d.",
    write.df = "dm_write() needs a data.frame.",
    write.nocols = "The dataset has no columns.",
    write.sent = "The dataset \"%s\" is being sent to the app (%d rows, %d columns).",
    write.log = "Created with dm_write() in R",
    plot.gone = "The plot no longer exists in the R session.",
    labels.named = "Value labels must be a named vector, for example c(\"Man\" = 1, \"Woman\" = 2).",
    step.nofunction = "The code must be a function: function(df) { ... }.",
    step.notframe = "The function must return a data.frame.",
    run.none = "The app's commands are only within reach of code that you run yourself: in the console, in a notebook or as a saved script. A function from an earlier run reaches them when the code mentions dm_run().",
    run.args = "Give the command's arguments by name, for example dm_run(\"read_rows\", dataset = \"Name\", limit = 10).",
    run.changed = "The expression asked for something else when it was evaluated again after a command. Put the command on a line of its own and keep the answer in a variable."
  )
)

# Message in the session language, formatted with sprintf when arguments are given.
.dm_msg <- function(key, ...) {
  table <- .dataspatium$messages[[.dataspatium$lang]]
  if (is.null(table)) table <- .dataspatium$messages$en
  text <- table[[key]]
  if (is.null(text)) text <- .dataspatium$messages$en[[key]]
  if (is.null(text)) text <- key
  if (...length()) sprintf(text, ...) else text
}

# ---- index of datasets mirrored by the app ---------------------------------------------------

dm_index <- function() {
  # Tab-separated so that base R can read it without loading any package.
  path <- file.path(.dataspatium$data_dir, "index.tsv")
  empty <- data.frame(id = character(), name = character(), shortName = character(), folder = character(), file = character(),
                      rowCount = integer(), columnCount = integer(), updatedAt = character(), stringsAsFactors = FALSE)
  if (!file.exists(path)) return(empty)
  idx <- utils::read.delim(path, sep = "\t", quote = "", stringsAsFactors = FALSE, encoding = "UTF-8",
                           colClasses = "character", na.strings = character())
  if (NROW(idx) == 0) return(empty)
  if (is.null(idx$shortName)) idx$shortName <- ""
  if (is.null(idx$folder)) idx$folder <- ""
  idx$rowCount <- as.integer(idx$rowCount)
  idx$columnCount <- as.integer(idx$columnCount)
  idx$waiting <- if (is.null(idx$waiting)) 0L else as.integer(idx$waiting)
  idx
}

# Minimal JSON string escaping for the metadata we write (avoids depending on jsonlite at startup).
.dm_json_string <- function(x) {
  x <- as.character(x)[1]
  if (is.na(x)) return("null")
  x <- gsub("\\\\", "\\\\\\\\", x)
  x <- gsub("\"", "\\\\\"", x)
  x <- gsub("\n", "\\\\n", x)
  x <- gsub("\r", "\\\\r", x)
  x <- gsub("\t", "\\\\t", x)
  paste0("\"", x, "\"")
}

# Value labels (SPSS and Stata codes with names) travel as JSON in _columns.value_labels:
# {"values":"codes" or "labels","labels":[[code,"label"],...]}. "labels" means that the column already holds
# the labels (an SPSS import with labels as text) and the codes are kept for export.
.dm_labels_json <- function(labs, values = "codes") {
  if (is.null(labs) || !length(labs)) return(NA_character_)
  codes <- unname(labs)
  codes <- if (is.numeric(codes)) as.character(codes) else vapply(as.character(codes), .dm_json_string, character(1))
  pairs <- paste0("[", codes, ",", vapply(names(labs), .dm_json_string, character(1)), "]", collapse = ",")
  paste0("{\"values\":\"", values, "\",\"labels\":[", pairs, "]}")
}

# A bundled package, installed on first use (pkg:: alone does not go through webR's install shim).
.dm_need <- function(pkg) {
  if (!requireNamespace(pkg, quietly = TRUE)) suppressWarnings(webr::install(pkg, quiet = TRUE))
  requireNamespace(pkg, quietly = TRUE)
}

# A column holding codes with value labels becomes haven::labelled; a column that already holds the labels
# keeps them as text, with the JSON as the attribute "value_labels" so that dm_write() keeps it.
.dm_apply_labels <- function(x, json) {
  if (is.null(json) || is.na(json) || !nzchar(json)) return(x)
  if (!.dm_need("jsonlite")) { attr(x, "value_labels") <- json; return(x) }
  vl <- jsonlite::fromJSON(json, simplifyVector = FALSE)
  if (identical(vl$values, "labels") || !length(vl$labels) || !.dm_need("haven")) { attr(x, "value_labels") <- json; return(x) }
  codes <- unlist(lapply(vl$labels, `[[`, 1))
  labs <- if (is.numeric(x)) as.numeric(codes) else as.character(codes)
  if (is.integer(x) && is.numeric(labs) && all(labs == round(labs))) labs <- as.integer(labs)
  names(labs) <- vapply(vl$labels, function(p) as.character(p[[2]]), character(1))
  keep <- attributes(x)[intersect(names(attributes(x)), c("label", "description", "unit"))]
  y <- haven::labelled(as.vector(x), labels = labs)
  for (a in names(keep)) attr(y, a) <- keep[[a]]
  y
}

# Value labels for one column, as a named vector c("Man" = 1, "Kvinna" = 2). to = "labels" replaces the
# codes with their labels, to = "codes" turns labels back into codes, NULL only sets the labels and NULL
# labels remove them. Values without a code or label stay as they are.
dm_value_labels <- function(x, labels, to = NULL) {
  keep <- attributes(x)[intersect(names(attributes(x)), c("label", "description", "unit"))]
  old <- attr(x, "value_labels", exact = TRUE)
  v <- if (is.factor(x)) as.character(x) else as.vector(unclass(x))
  restore <- function(y) { for (a in names(keep)) attr(y, a) <- keep[[a]]; y }
  if (!length(labels)) return(restore(v))
  if (is.null(names(labels))) stop(.dm_msg("labels.named"), call. = FALSE)
  if (identical(to, "codes")) {
    i <- match(as.character(v), names(labels))
    v <- ifelse(is.na(i), as.character(v), as.character(unname(labels)[i]))
    if (is.numeric(labels) && !anyNA(suppressWarnings(as.numeric(v[!is.na(v)])))) v <- as.numeric(v)
  } else if (identical(to, "labels")) {
    i <- match(as.character(v), as.character(unname(labels)))
    v <- ifelse(is.na(i), as.character(v), names(labels)[i])
  }
  as_text <- identical(to, "labels") || (is.null(to) && !is.null(old) && grepl('"values":"labels"', old, fixed = TRUE))
  if (!as_text && is.numeric(v) == is.numeric(labels) && .dm_need("haven")) {
    return(restore(haven::labelled(v, labels = if (is.numeric(v)) labels else stats::setNames(as.character(labels), names(labels)))))
  }
  restore(structure(v, value_labels = .dm_labels_json(labels, if (as_text) "labels" else "codes")))
}

# For SPSS and Stata: columns that hold the labels as text get their codes back as haven::labelled, when
# every value has a code or is a number among numeric codes; other columns are left as they are.
.dm_labels_for_export <- function(df) {
  df[] <- lapply(df, function(x) {
    j <- attr(x, "value_labels", exact = TRUE)
    if (is.null(j) || !.dm_need("jsonlite") || !.dm_need("haven")) return(x)
    vl <- jsonlite::fromJSON(j, simplifyVector = FALSE)
    if (!identical(vl$values, "labels") || !length(vl$labels)) return(x)
    codes <- unlist(lapply(vl$labels, `[[`, 1))
    labs <- vapply(vl$labels, function(p) as.character(p[[2]]), character(1))
    y <- codes[match(as.character(x), labs)]
    # A value without a label may itself be a code (3 when only 1 and 2 have labels).
    rest <- is.na(y) & !is.na(x)
    if (is.numeric(codes) && any(rest)) y[rest] <- suppressWarnings(as.numeric(as.character(x[rest])))
    if (any(is.na(y) & !is.na(x))) return(x)
    a <- attr(x, "label", exact = TRUE)
    y <- haven::labelled(y, labels = stats::setNames(codes, labs))
    if (!is.null(a)) attr(y, "label") <- a
    y
  })
  df
}

#' List the datasets available to R.
dm_list <- function() {
  idx <- dm_index()
  if (nrow(idx) == 0) {
    message(.dm_msg("list.empty"))
    return(invisible(idx))
  }
  out <- idx[, c("name", "shortName", "folder", "rowCount", "columnCount", "updatedAt", "id")]
  names(out) <- c("namn", "kortnamn", "mapp", "rader", "kolumner", "ändrad", "id")
  out
}

#' Resolve a dataset reference (id, short name, exact name, case-insensitive name or unique prefix) to an id.
dm_find <- function(x) {
  idx <- dm_index()
  if (nrow(idx) == 0) stop(.dm_msg("find.none"), call. = FALSE)
  x <- as.character(x)[1]
  hit <- which(idx$id == x)
  if (!length(hit)) hit <- which(idx$name == x)
  if (!length(hit)) hit <- which(idx$shortName == tolower(x))
  if (!length(hit)) hit <- which(tolower(idx$name) == tolower(x))
  # "Mapp/Namn" or "mapp/kortnamn" addresses a dataset through its folder.
  qualified <- ifelse(nzchar(idx$folder), paste0(idx$folder, "/", idx$name), idx$name)
  qshort <- ifelse(nzchar(idx$folder), paste0(idx$folder, "/", idx$shortName), idx$shortName)
  if (!length(hit)) hit <- which(tolower(qualified) == tolower(x))
  if (!length(hit)) hit <- which(tolower(qshort) == tolower(x))
  if (!length(hit)) hit <- which(startsWith(tolower(idx$name), tolower(x)))
  if (length(hit) == 1) return(idx$id[hit])
  if (length(hit) > 1) stop(.dm_msg("find.many", x, paste(idx$name[hit], collapse = ", ")), call. = FALSE)
  stop(.dm_msg("find.missing", x), call. = FALSE)
}

# Says when a model has steps in Rita that are not approved: they are not in what is read (P-3182).
.dm_say_waiting <- function(id) {
  idx <- dm_index()
  n <- idx$waiting[idx$id == id]
  if (length(n) == 1 && !is.na(n) && n > 0) message(.dm_msg("read.waiting", n))
}

.dm_connect <- function(file) {
  con <- DBI::dbConnect(RSQLite::SQLite(), file)
  con
}

#' Read a dataset into a data.frame, restoring Dataspatium's column types.
#' @param x name or id
#' @param columns optional character vector of columns to read
#' @param where optional SQL condition, e.g. "lan = 'Skåne län'"
#' @param n maximum number of rows
dm_read <- function(x, columns = NULL, where = NULL, n = Inf) {
  id <- dm_find(x)
  file <- file.path(.dataspatium$data_dir, paste0(id, ".sqlite"))
  if (!file.exists(file)) stop(.dm_msg("read.notmirrored", x), call. = FALSE)
  .dm_say_waiting(id)
  .dm_read_file(file, columns = columns, where = where, n = n, id = id)
}

# The dataset chosen in the app as df in the session, for code that uses df without making it (data/selected-frame). A df
# that the person made, or changed, stays as it is. Gives "given" when df is the dataset now, "own" when it is the person's.
.dm_offer_df <- function(id) {
  idx <- dm_index()
  key <- paste(id, idx$updatedAt[idx$id == id])
  if (exists("df", envir = globalenv(), inherits = FALSE)) {
    if (is.null(.dataspatium$offered_key) || !identical(get("df", envir = globalenv()), .dataspatium$offered)) return("own")
    if (identical(.dataspatium$offered_key, key)) return("given")
  }
  df <- dm_read(id)
  .dataspatium$offered <- df
  .dataspatium$offered_key <- key
  assign("df", df, envir = globalenv())
  "given"
}

# A Dataspatium SQLite file as a data.frame (dm_read() and the code steps in recipes).
.dm_read_file <- function(file, columns = NULL, where = NULL, n = Inf, id = NULL) {
  con <- .dm_connect(file)
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  cols <- DBI::dbReadTable(con, "_columns")
  cols <- cols[order(cols$position), , drop = FALSE]
  select <- if (is.null(columns)) "*" else paste(vapply(columns, function(c) as.character(DBI::dbQuoteIdentifier(con, c)), character(1)), collapse = ", ")
  sql <- paste0("select ", select, " from data")
  if (!is.null(where) && nzchar(where)) sql <- paste0(sql, " where ", where)
  if (is.finite(n)) sql <- paste0(sql, " limit ", as.integer(n))
  df <- DBI::dbGetQuery(con, sql)
  # The order the columns have in the app, which the file's own table does not follow when they have been moved.
  if (is.null(columns)) {
    known <- intersect(cols$name, names(df))
    df <- df[, c(known, setdiff(names(df), known)), drop = FALSE]
  }
  for (i in seq_len(nrow(cols))) {
    nm <- cols$name[i]
    if (!nm %in% names(df)) next
    type <- cols$type[i]
    v <- df[[nm]]
    if (type == "date") df[[nm]] <- as.Date(v)
    else if (type == "datetime") df[[nm]] <- as.POSIXct(v, tz = "UTC", format = "%Y-%m-%d %H:%M:%S")
    else if (type == "boolean") df[[nm]] <- as.logical(v)
    else if (type == "integer" && is.numeric(v) && all(is.na(v) | abs(v) < 2^31)) df[[nm]] <- as.integer(v)
    # Column metadata as attributes (haven-style "label", plus "description" and "unit" when set).
    for (a in c("label", "description", "unit")) {
      if (!a %in% names(cols)) next
      val <- cols[[a]][i]
      if (!is.na(val) && nzchar(val) && !(a == "label" && identical(val, nm))) attr(df[[nm]], a) <- val
    }
    if ("value_labels" %in% names(cols)) df[[nm]] <- .dm_apply_labels(df[[nm]], cols$value_labels[i])
  }
  meta <- DBI::dbReadTable(con, "_meta")
  if (is.null(id)) id <- meta$value[meta$key == "id"]
  attr(df, "dataspatium") <- list(id = id, name = meta$value[meta$key == "name"], columns = cols)
  df
}

.dm_type_of <- function(col) {
  if (inherits(col, "Date")) "date"
  else if (inherits(col, "POSIXt")) "datetime"
  else if (is.logical(col)) "boolean"
  else if (is.integer(col)) "integer"
  else if (is.numeric(col)) "number"
  else "text"
}

#' Hand a data.frame to the app as a new dataset. The app picks up the file after the command ends.
#' @return the new dataset id (invisibly)
dm_write <- function(df, name = NULL, description = "", labels = NULL, descriptions = NULL, units = NULL) {
  if (!is.data.frame(df)) stop(.dm_msg("write.df"), call. = FALSE)
  expression <- deparse(substitute(df))[1]
  if (is.null(name)) name <- expression
  write <- function() {
    dir.create(.dataspatium$out_dir, showWarnings = FALSE, recursive = TRUE)
    id <- paste0("ds_r", format(Sys.time(), "%Y%m%d%H%M%S"), sample(1000:9999, 1))
    file <- file.path(.dataspatium$out_dir, paste0(id, ".sqlite"))
    dims <- .dm_write_file(df, file, id, name, description = description, labels = labels, descriptions = descriptions, units = units,
                           source_json = paste0("{\"kind\":\"r\",\"expression\":", .dm_json_string(expression), "}"))
    list(id = id, file = file, dims = dims)
  }
  made <- if (isTRUE(.dm_calls$on)) .dm_hand_over(name, write) else write()
  cat(sprintf("[dataspatium:write] %s\n", made$file))
  message(.dm_msg("write.sent", name, made$dims[1], made$dims[2]))
  invisible(made$id)
}

# Write a data.frame as a Dataspatium SQLite file (dm_write() and the code steps). Returns c(rows, columns).
.dm_write_file <- function(df, file, id, name, description = "", labels = NULL, descriptions = NULL, units = NULL, source_json = "{\"kind\":\"r\"}") {
  # Variable labels (SPSS, Stata, SAS) become column labels unless given explicitly; "description" and
  # "unit" attributes (as set by dm_read) become column descriptions and units.
  attr_of <- function(a) vapply(df, function(x) { l <- attr(x, a, exact = TRUE); if (is.null(l)) NA_character_ else as.character(l)[1] }, character(1))
  if (is.null(labels)) labels <- attr_of("label")
  if (is.null(descriptions)) descriptions <- attr_of("description")
  if (is.null(units)) units <- attr_of("unit")
  # Value labels: from haven::labelled columns (codes) or the "value_labels" attribute that dm_read() set.
  value_labels <- vapply(df, function(x) {
    if (inherits(x, "haven_labelled")) return(.dm_labels_json(attr(x, "labels", exact = TRUE)))
    j <- attr(x, "value_labels", exact = TRUE)
    if (is.null(j)) NA_character_ else as.character(j)[1]
  }, character(1))
  df[] <- lapply(df, function(x) if (inherits(x, "haven_labelled")) as.vector(unclass(x)) else x)
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  if (!ncol(df)) stop(.dm_msg("write.nocols"), call. = FALSE)
  labels <- as.character(labels); length(labels) <- ncol(df)
  labels <- ifelse(is.na(labels) | labels == "", names(df), labels)
  descriptions <- as.character(descriptions); length(descriptions) <- ncol(df)
  units <- as.character(units); length(units) <- ncol(df)
  if (file.exists(file)) invisible(file.remove(file))
  types <- vapply(df, .dm_type_of, character(1))
  out <- df
  for (nm in names(out)) {
    col <- out[[nm]]
    type <- types[[nm]]
    if (type == "date") out[[nm]] <- format(col, "%Y-%m-%d")
    else if (type == "datetime") out[[nm]] <- format(col, "%Y-%m-%d %H:%M:%S", tz = "UTC")
    else if (type == "boolean") out[[nm]] <- as.integer(col)
    else if (type == "text") out[[nm]] <- as.character(col)
  }
  sql_types <- c(text = "TEXT", integer = "INTEGER", number = "REAL", date = "TEXT", datetime = "TEXT", boolean = "INTEGER")
  con <- .dm_connect(file)
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  qi <- function(x) vapply(x, function(v) as.character(DBI::dbQuoteIdentifier(con, v)), character(1))
  DBI::dbExecute(con, paste0("create table data (", paste(paste(qi(names(out)), sql_types[types]), collapse = ", "), ")"))
  DBI::dbAppendTable(con, "data", out)
  DBI::dbExecute(con, "create table _columns (position integer, name text, type text, label text, format text, source_name text, description text, unit text, value_labels text)")
  DBI::dbAppendTable(con, "_columns", data.frame(position = seq_along(out) - 1L, name = names(out), type = unname(types),
                                                 label = unname(labels), format = NA_character_, source_name = names(out),
                                                 description = unname(descriptions), unit = unname(units),
                                                 value_labels = unname(value_labels), stringsAsFactors = FALSE))
  now <- format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
  DBI::dbExecute(con, "create table _meta (key text primary key, value text)")
  DBI::dbAppendTable(con, "_meta", data.frame(
    key = c("id", "name", "description", "createdAt", "updatedAt", "rowCount", "columnCount", "source"),
    value = c(id, name, description, now, now, as.character(nrow(out)), as.character(ncol(out)), source_json),
    stringsAsFactors = FALSE))
  DBI::dbExecute(con, "create table _log (ts text, action text, details text)")
  DBI::dbAppendTable(con, "_log", data.frame(ts = now, action = "r",
    details = paste0("{\"message\":", .dm_json_string(.dm_msg("write.log")), "}"), stringsAsFactors = FALSE))
  c(nrow(out), ncol(out))
}

# ---- the app's commands ------------------------------------------------------------------------
# From file:// R cannot wait for the page, so a run that may ask for commands goes one expression at a time (src/data/r-bridge.js):
# an expression that asks for one is stopped there, the app runs the command, and the expression is evaluated again from its start
# with the answers it has had. What it did before it was stopped is taken back first, so that nothing is done twice: the variables,
# the random numbers and the files. A dataset given to dm_write() is kept, and not written again.
.dm_calls <- new.env()
.dm_calls$on <- FALSE
.dm_calls$most <- 20 * 1024^2 # of the user's files, bytes kept to take back

#' Run one of the app's commands, the same as the command line, the AI assistant and the flows use, and get its answer as a list
#' (a table's rows as a data.frame):
#'   rows <- dm_run("read_rows", dataset = "Kommuner", limit = 10)$rows
#'   dm_run("table.rename_column", dataset = "Kommuner", column = "a", name = "b")
#' A command that changes something is shown in the app, where the person approves it; without that it is an error, as for any other
#' command that fails. dm_commands() lists the commands and dm_help("read_rows") tells of one.
dm_run <- function(.command, ...) {
  args <- list(...)
  if (!is.character(.command) || length(.command) != 1 || !nzchar(.command)) stop(.dm_msg("run.args"), call. = FALSE)
  if (length(args) && (is.null(names(args)) || any(names(args) == ""))) stop(.dm_msg("run.args"), call. = FALSE)
  .dm_ask(.command, args)
}
#' The app's commands as a data.frame: name, writes (whether it changes something) and what it does.
dm_commands <- function() .dm_ask("?commands", list())
#' What a command does, its arguments and an example; also of an operation by its address, such as "model.create_wall".
dm_help <- function(.command = NULL) {
  cat(.dm_ask("?help", list(name = .command)), "\n", sep = "")
  invisible()
}

.dm_ask <- function(name, args) {
  if (!isTRUE(.dm_calls$on)) stop(.dm_msg("run.none"), call. = FALSE)
  names(args) <- if (length(args)) names(args) else character()
  json <- as.character(jsonlite::toJSON(args, auto_unbox = TRUE, null = "null", na = "null", digits = NA, POSIXt = "ISO8601"))
  answer <- .dm_once(name, function() invokeRestart("dm_need", list(name = name, args = json)))
  if (!isTRUE(answer$ok)) stop(if (is.null(answer$error)) name else answer$error, call. = FALSE)
  answer$result
}

# What an expression does once, however often it is evaluated: a command, or a dataset handed over.
.dm_once <- function(key, run) {
  .dm_calls$n <- .dm_calls$n + 1L
  if (.dm_calls$n > length(.dm_calls$had)) return(run())
  was <- .dm_calls$had[[.dm_calls$n]]
  if (!identical(was$key, key)) stop(.dm_msg("run.changed"), call. = FALSE)
  was$answer
}

# A dataset written in an expression that may be evaluated again: kept as it is, with the random numbers as they were after it.
.dm_hand_over <- function(name, write) {
  key <- paste("dm_write", name)
  was <- .dm_once(key, function() {
    made <- write()
    .dm_calls$had <- c(.dm_calls$had, list(list(key = key, answer = list(made = made, seed = get(".Random.seed", envir = globalenv())))))
    .dm_calls$files[[made$file]] <- list(size = NA, time = NA, bytes = NULL)
    NULL
  })
  if (is.null(was)) was <- .dm_calls$had[[.dm_calls$n]]$answer
  assign(".Random.seed", was$seed, envir = globalenv())
  was$made
}

# The user's files as they are. The contents are kept while there is room; a larger file is not taken back.
.dm_paths <- function() list.files(unique(c(.dm_calls$home, .dataspatium$out_dir)), all.files = TRUE, full.names = TRUE, recursive = TRUE, no.. = TRUE)
.dm_files <- function() {
  before <- .dm_calls$files
  paths <- .dm_paths()
  info <- file.info(paths, extra_cols = FALSE)
  small <- !is.na(info$size) & cumsum(ifelse(is.na(info$size), 0, info$size)) <= .dm_calls$most
  .dm_calls$files <- stats::setNames(lapply(seq_along(paths), function(i) {
    now <- list(size = info$size[i], time = info$mtime[i])
    old <- before[[paths[i]]]
    if (!is.null(old) && identical(old[c("size", "time")], now)) return(old)
    c(now, list(bytes = if (small[i]) readBin(paths[i], "raw", info$size[i])))
  }), paths)
}
.dm_files_back <- function() {
  unlink(setdiff(.dm_paths(), names(.dm_calls$files)))
  for (path in names(.dm_calls$files)) {
    bytes <- .dm_calls$files[[path]]$bytes
    if (is.null(bytes) || (file.exists(path) && identical(readBin(path, "raw", file.size(path)), bytes))) next
    dir.create(dirname(path), showWarnings = FALSE, recursive = TRUE)
    writeBin(bytes, path)
  }
}
.dm_vars_back <- function() {
  rm(list = setdiff(ls(globalenv(), all.names = TRUE), names(.dm_calls$vars)), envir = globalenv())
  list2env(.dm_calls$vars, globalenv())
}

.dm_start <- function(code) {
  .dm_calls$need <- NULL
  .dm_calls$failed <- FALSE
  .dm_calls$exprs <- expression()
  .dm_calls$home <- getwd()
  .dm_calls$exprs <- parse(text = code, keep.source = isTRUE(getOption("keep.source")), encoding = "UTF-8")
  # Numbers drawn before a command must be the same when the expression is evaluated again, so there is a seed from the start.
  if (!exists(".Random.seed", envir = globalenv(), inherits = FALSE)) set.seed(NULL)
  .dm_calls$i <- 0L
  .dm_next()
  invisible()
}
.dm_next <- function() {
  .dm_calls$i <- .dm_calls$i + 1L
  .dm_calls$had <- list()
  if (.dm_calls$i > length(.dm_calls$exprs)) return(invisible())
  .dm_calls$vars <- as.list(globalenv(), all.names = TRUE)
  .dm_files()
  invisible()
}
# Evaluates the expression in turn. The mark after it lets the app join a line that the next expression goes on with.
.dm_go <- function() {
  if (.dm_calls$i > length(.dm_calls$exprs)) return(invisible())
  .dm_calls$need <- NULL
  .dm_calls$failed <- TRUE
  .dm_calls$n <- 0L
  .dm_calls$on <- TRUE
  on.exit(.dm_calls$on <- FALSE)
  need <- withRestarts({
    value <- withVisible(eval(.dm_calls$exprs[[.dm_calls$i]], globalenv()))
    if (value$visible) if (isS4(value$value)) methods::show(value$value) else print(value$value)
    NULL
  }, dm_need = function(need) need)
  .dm_calls$failed <- FALSE
  if (is.null(need)) {
    cat("\001\n")
    .dm_next()
  } else {
    .dm_files_back()
    .dm_vars_back()
    .dm_calls$need <- need
  }
  invisible()
}
# What the app does next, as JSON: a command, the next expression or nothing more.
.dm_then <- function() {
  as.character(jsonlite::toJSON(if (is.null(.dm_calls$need)) list(more = !.dm_calls$failed && .dm_calls$i <= length(.dm_calls$exprs)) else .dm_calls$need, auto_unbox = TRUE))
}
.dm_done <- function() {
  rm(list = intersect(c("vars", "files", "had", "exprs", "need"), ls(.dm_calls)), envir = .dm_calls)
  invisible()
}
.dm_answer <- function(file) {
  text <- readChar(file, file.size(file), useBytes = TRUE)
  Encoding(text) <- "UTF-8"
  unlink(file)
  .dm_calls$had <- c(.dm_calls$had, list(list(key = .dm_calls$need$name, answer = .dm_read_answer(text))))
  .dm_files()
  invisible()
}
.dm_read_answer <- function(text) {
  out <- jsonlite::fromJSON(text)
  # A table's rows hold values of different kinds side by side, so they become columns, each of its own kind.
  columns <- if (is.list(out$result) && !is.data.frame(out$result)) out$result$columns
  if (!is.character(columns) || is.null(out$result$rows)) return(out)
  rows <- jsonlite::fromJSON(text, simplifyVector = FALSE)$result$rows
  if (!is.list(rows) || !all(lengths(rows) == length(columns))) return(out)
  table <- lapply(seq_along(columns), function(k) unlist(lapply(rows, function(row) if (is.null(row[[k]])) NA else row[[k]])))
  if (!length(rows)) table <- lapply(columns, function(k) character())
  names(table) <- columns
  out$result$rows <- as.data.frame(table, optional = TRUE, stringsAsFactors = FALSE)
  out
}

# A code step in a recipe: `code` is an R expression giving a function(df); its result replaces the dataset's
# table. Called by the app with the dataset as a SQLite file; `limit` keeps only the first rows (preview).
.dm_run_step <- function(code, in_file, out_file, limit = NULL, name = "") {
  df <- .dm_read_file(in_file)
  if (!is.null(limit)) df <- utils::head(df, limit)
  step <- eval(parse(text = code), envir = new.env(parent = globalenv()))
  if (!is.function(step)) stop(.dm_msg("step.nofunction"), call. = FALSE)
  out <- step(df)
  if (is.null(out)) out <- df
  if (!is.data.frame(out)) stop(.dm_msg("step.notframe"), call. = FALSE)
  meta <- attr(df, "dataspatium")
  if (!nzchar(name) && !is.null(meta$name)) name <- meta$name
  dims <- .dm_write_file(out, out_file, "step", name, source_json = "{\"kind\":\"r_step\"}")
  cat(sprintf("[dataspatium:step] %d %d\n", dims[1], dims[2]))
  invisible(dims)
}

# ---- plots -------------------------------------------------------------------------------------

#' Colour palette shared with the app (Okabe-Ito).
dm_palette <- function(n = NULL) {
  if (is.null(n)) .dataspatium$palette else rep_len(.dataspatium$palette, n)
}

#' ggplot2 theme matching the app's look.
theme_dataspatium <- function(base_size = 12, base_family = "") {
  ggplot2::theme_minimal(base_size = base_size, base_family = base_family) +
    ggplot2::theme(
      panel.grid.minor = ggplot2::element_blank(),
      panel.grid.major = ggplot2::element_line(colour = "#e1e4e9"),
      plot.title = ggplot2::element_text(face = "bold"),
      plot.title.position = "plot",
      plot.background = ggplot2::element_rect(fill = "white", colour = NA),
      axis.title = ggplot2::element_text(colour = "#545c69"),
      legend.position = "bottom"
    )
}
scale_colour_dataspatium <- function(...) ggplot2::scale_colour_manual(values = dm_palette(), ...)
scale_color_dataspatium <- scale_colour_dataspatium
scale_fill_dataspatium <- function(...) ggplot2::scale_fill_manual(values = dm_palette(), ...)

setHook(packageEvent("ggplot2", "attach"), function(...) {
  ggplot2::theme_set(theme_dataspatium())
  options(ggplot2.discrete.colour = dm_palette(), ggplot2.discrete.fill = dm_palette())
})

#' Record the current plot (called by the app after each command that drew something).
dm_plot_record <- function(key) {
  if (!length(grDevices::dev.list())) return(invisible(FALSE))
  rec <- tryCatch(grDevices::recordPlot(), error = function(e) NULL)
  if (is.null(rec)) return(invisible(FALSE))
  .dataspatium$plots[[as.character(key)]] <- rec
  if (length(.dataspatium$plots) > 30) .dataspatium$plots <- .dataspatium$plots[-1]
  invisible(TRUE)
}

#' Export a recorded plot to SVG, PNG or PDF.
dm_plot_export <- function(key, format = c("svg", "png", "pdf"), file, width = 7, height = 5, dpi = 150) {
  format <- match.arg(format)
  rec <- .dataspatium$plots[[as.character(key)]]
  if (is.null(rec)) stop(.dm_msg("plot.gone"), call. = FALSE)
  if (format == "svg" && !requireNamespace("svglite", quietly = TRUE)) suppressWarnings(webr::install("svglite", quiet = TRUE))
  if (format == "svg") svglite::svglite(file, width = width, height = height)
  else if (format == "png") grDevices::png(file, width = width, height = height, units = "in", res = dpi)
  else grDevices::pdf(file, width = width, height = height)
  on.exit(grDevices::dev.off(), add = TRUE)
  grDevices::replayPlot(rec)
  invisible(file)
}

# ---- session setup -----------------------------------------------------------------------------

#' Called once by the app after R has started.
#' @param lang language code for user-facing messages (sv, da, nb, fi, is or en)
dm_setup <- function(lang = "sv") {
  if (is.character(lang) && length(lang) == 1 && !is.null(.dataspatium$messages[[lang]])) .dataspatium$lang <- lang
  dir.create(.dataspatium$data_dir, showWarnings = FALSE, recursive = TRUE)
  dir.create(.dataspatium$out_dir, showWarnings = FALSE, recursive = TRUE)
  # Packages dm_read()/dm_write() need; svglite is installed on first SVG export.
  suppressWarnings(webr::install(c("DBI", "RSQLite"), quiet = TRUE))
  options(
    device = function(...) { webr::canvas(width = 672, height = 448, ...); grDevices::dev.control(displaylist = "enable") },
    webr.show_menu = FALSE,
    warn = 1,
    width = 110,
    OutDec = "."
  )
  webr::shim_install()
  invisible(TRUE)
}

#' Read the edges of a graph dataset (kind "graph") as a data.frame: id, kalla (source), mal (target), typ,
#' and the edge properties as columns. Nodes are read with dm_read(); igraph::graph_from_data_frame() joins them.
#' @param x name or id of the graph dataset
dm_read_edges <- function(x) {
  id <- dm_find(x)
  file <- file.path(.dataspatium$data_dir, paste0(id, ".sqlite"))
  if (!file.exists(file)) stop(.dm_msg("read.notmirrored", x), call. = FALSE)
  con <- .dm_connect(file)
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  tables <- DBI::dbListTables(con)
  if (!"_edges" %in% tables) stop("not a graph dataset", call. = FALSE)
  df <- DBI::dbGetQuery(con, "select id, kalla, mal, typ, egenskaper from _edges")
  .dm_expand_json(df, "egenskaper")
}

# Expand a column of JSON objects into columns (graph node and edge properties).
.dm_expand_json <- function(df, column) {
  if (!column %in% names(df) || !requireNamespace("jsonlite", quietly = TRUE)) return(df)
  parsed <- lapply(df[[column]], function(s) if (is.na(s) || !nzchar(s)) list() else tryCatch(jsonlite::fromJSON(s, simplifyVector = TRUE), error = function(e) list()))
  keys <- unique(unlist(lapply(parsed, names)))
  for (k in keys) {
    if (k %in% names(df)) next
    df[[k]] <- vapply(parsed, function(p) { v <- p[[k]]; if (is.null(v) || length(v) == 0) NA_character_ else if (length(v) > 1 || is.list(v)) jsonlite::toJSON(v, auto_unbox = TRUE) else as.character(v) }, character(1))
    nums <- suppressWarnings(as.numeric(df[[k]]))
    if (all(is.na(df[[k]]) | !is.na(nums))) df[[k]] <- nums
  }
  df[[column]] <- NULL
  df
}

#' Nodes of a graph dataset with their properties as columns (id, etikett, namn, ...).
dm_read_nodes <- function(x) .dm_expand_json(dm_read(x), "egenskaper")

# Properties and quantities of a building model (dataset kind "model"), one row per value.
.dm_read_model_table <- function(x, table) {
  id <- dm_find(x)
  file <- file.path(.dataspatium$data_dir, paste0(id, ".sqlite"))
  if (!file.exists(file)) stop(.dm_msg("read.notmirrored", x), call. = FALSE)
  con <- .dm_connect(file)
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  if (!table %in% DBI::dbListTables(con)) stop("not an IFC model", call. = FALSE)
  .dm_say_waiting(id)
  DBI::dbGetQuery(con, paste0("select * from ", table))
}
dm_read_properties <- function(x) .dm_read_model_table(x, "_properties")
dm_read_quantities <- function(x) .dm_read_model_table(x, "_quantities")

# Periods as the recipes write them: 2024-03, 2024-Q1 and 2024, from 2024M03, 2024K1, 2024-Q1, Q1 2024, 202403, 2024 or a date.
dm_period <- function(x, frequency = "auto") {
  vapply(as.character(x), function(s) {
    s <- trimws(s)
    y <- m <- q <- NA_integer_
    if (is.na(s)) return(NA_character_)
    if (grepl("^[0-9]{4}$", s)) y <- as.integer(s)
    else if (grepl("^[0-9]{4}[-/ ]?[KkQqT][1-4]$", s)) { y <- as.integer(substr(s, 1, 4)); q <- as.integer(substr(s, nchar(s), nchar(s))) }
    else if (grepl("^[KkQq][1-4][-/ ][0-9]{4}$", s)) { y <- as.integer(substr(s, nchar(s) - 3, nchar(s))); q <- as.integer(substr(s, 2, 2)) }
    else if (grepl("^[0-9]{4}[-/ ]?[Mm]?[0-9]{1,2}(-[0-9]{1,2}.*)?$", s)) {
      y <- as.integer(substr(s, 1, 4))
      m <- as.integer(sub("^[-/ ]?[Mm]?([0-9]{1,2}).*$", "\\1", substr(s, 5, nchar(s))))
      if (m < 1 || m > 12) return(NA_character_)
      q <- ceiling(m / 3)
    } else return(NA_character_)
    if (frequency == "year") return(as.character(y))
    if (frequency == "quarter") return(if (is.na(q)) NA_character_ else paste0(y, "-Q", q))
    if (frequency == "month") return(if (is.na(m)) NA_character_ else sprintf("%d-%02d", y, m))
    if (!is.na(m)) return(sprintf("%d-%02d", y, m))
    if (!is.na(q)) return(paste0(y, "-Q", q))
    as.character(y)
  }, character(1), USE.NAMES = FALSE)
}
# The first day of a period from dm_period().
dm_period_date <- function(x) {
  x <- dm_period(x)
  out <- ifelse(grepl("-Q", x), sprintf("%s-%02d-01", substr(x, 1, 4), (as.integer(substr(x, 7, 7)) - 1) * 3 + 1), ifelse(nchar(x) == 7, paste0(x, "-01"), paste0(x, "-01-01")))
  out[is.na(x)] <- NA
  out
}
# How many periods a year a column holds: 12, 4 or 1.
dm_periods_per_year <- function(x) {
  x <- dm_period(x)[1]
  if (is.na(x) || nchar(x) == 4) 1 else if (grepl("-Q", x)) 4 else 12
}

# ---- the steps of a recipe ---------------------------------------------------------------------
# The R that a recipe writes calls these, so that a step gives the same answer here as in the app: the same order for texts (by their
# characters, not by a language), empty values first when rows are taken in the order of a column, and the rows left where they are.

# The app's SQL expression for every row, such as "yta > 100 and region = 'Norr'", as a type of the app. It is only asked, in a file of
# its own where no extension can be loaded.
dm_sql <- function(df, expression, type = "boolean") {
  file <- tempfile(fileext = ".sqlite")
  .dm_write_file(as.data.frame(df), file, "sql", "sql")
  con <- DBI::dbConnect(RSQLite::SQLite(), file, loadable.extensions = FALSE)
  on.exit({ DBI::dbDisconnect(con); unlink(file) }, add = TRUE)
  r <- DBI::dbGetQuery(con, paste0("select typeof(v) as k, cast(v as text) as t, cast(v as real) as n from (select (", expression, "\n) as v, rowid as r from data) order by r"))
  if (type == "boolean") return(r$n != 0)
  if (type %in% c("text", "date", "datetime")) return(dm_as(as.character(r$t), type))
  n <- ifelse(r$k == "text", .dm_number(as.character(r$t), "point"), as.numeric(r$n))
  if (type == "integer" && all(is.na(n) | (n == round(n) & abs(n) < 2^31))) as.integer(n) else n
}

.dm_number <- function(s, decimal = "auto") {
  s <- trimws(s)
  last <- function(ch) vapply(gregexpr(ch, s, fixed = TRUE), max, numeric(1))
  comma <- if (decimal %in% c("comma", "point")) rep(decimal == "comma", length(s)) else last(",") > last(".")
  # A number that only reads with the other decimal sign has it.
  as_comma <- grepl("^[+-]?([0-9]{1,3}([ \u00a0\u202f.][0-9]{3})+|[0-9]+)(,[0-9]+)?$", s)
  as_point <- grepl("^[+-]?([0-9]{1,3}([ \u00a0\u202f,][0-9]{3})+|[0-9]+)([.][0-9]+)?$", s)
  comma <- ifelse(as_comma != as_point, as_comma, comma)
  power <- grepl("^[+-]?[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+$", s)
  s <- ifelse(power, sub(",", ".", s, fixed = TRUE), ifelse(comma, sub(",", ".", gsub("[ \u00a0\u202f.]", "", s), fixed = TRUE), gsub("[ \u00a0\u202f,]", "", s)))
  v <- suppressWarnings(as.numeric(s))
  v[!is.finite(v)] <- NA
  v
}

# A date or a point in time as "2024-01-31 00:00:00", from 2024-01-31, 31.1.2024, 20240131 or a pattern such as DD/MM/YYYY.
.dm_moment <- function(x, pattern = NULL) {
  if (inherits(x, "POSIXt")) return(format(x, "%Y-%m-%d %H:%M:%S", tz = "UTC"))
  if (inherits(x, "Date")) return(format(x, "%Y-%m-%d 00:00:00"))
  s <- trimws(as.character(x))
  if (!is.null(pattern) && nzchar(pattern) && pattern != "auto") {
    for (p in list(c("YYYY", "%Y"), c("YY", "%y"), c("MM", "%m"), c("M", "%m"), c("DD", "%d"), c("D", "%d"), c("HH", "%H"), c("mm", "%M"), c("ss", "%S"))) pattern <- sub(p[1], p[2], pattern, fixed = TRUE)
    return(format(strptime(s, pattern, tz = "UTC"), "%Y-%m-%d %H:%M:%S"))
  }
  vapply(s, function(v) {
    if (is.na(v)) return(NA_character_)
    parts <- function(re) { m <- regmatches(v, regexec(re, v))[[1]]; if (length(m)) suppressWarnings(as.integer(m[-1])) else NULL }
    say <- function(y, m, d, t = NULL) { t <- c(t, 0L, 0L, 0L)[1:3]; t[is.na(t)] <- 0L; sprintf("%04d-%02d-%02d %02d:%02d:%02d", y, m, d, t[1], t[2], t[3]) }
    clock <- "([0-9]{1,2}):([0-9]{2})(:([0-9]{2}))?)?"
    if (!is.null(p <- parts(paste0("^([0-9]{4})-([0-9]{2})-([0-9]{2})([T ]", clock)))) return(say(p[1], p[2], p[3], p[c(5, 6, 8)]))
    if (!is.null(p <- parts(paste0("^([0-9]{1,2})[./-]([0-9]{1,2})[./-]([0-9]{4})([[:space:]]+", clock, "$")))) return(say(p[3], p[2], p[1], p[c(5, 6, 8)]))
    if (!is.null(p <- parts("^([0-9]{4})([0-9]{2})([0-9]{2})$"))) return(say(p[1], p[2], p[3]))
    # Day numbers of a spreadsheet.
    n <- if (grepl("^[0-9]+([.][0-9]+)?$", v)) as.numeric(v) else NA
    if (!is.na(n) && n > 20000 && n < 80000) format(as.Date("1899-12-30") + round(n), "%Y-%m-%d 00:00:00") else NA_character_
  }, character(1), USE.NAMES = FALSE)
}

# A column as another type: text, number, integer, date, datetime or boolean. What the type cannot hold becomes NA.
dm_as <- function(x, type, decimal = "auto", pattern = NULL) {
  kind <- .dm_type_of(x)
  x <- if (inherits(x, c("Date", "POSIXt"))) x else if (is.factor(x)) as.character(x) else as.vector(unclass(x))
  if (type == "text") {
    if (kind == "number") return(vapply(x, function(v) if (is.na(v)) NA_character_ else if (v == round(v) && abs(v) < 1e15) sprintf("%.1f", v) else sprintf("%.15g", v), character(1), USE.NAMES = FALSE))
    if (kind == "datetime") return(format(x, "%Y-%m-%d %H:%M:%S", tz = "UTC"))
    return(as.character(if (kind == "boolean") as.integer(x) else x))
  }
  if (type %in% c("number", "integer")) {
    v <- if (kind %in% c("number", "integer", "boolean")) as.numeric(x) else .dm_number(as.character(x), decimal)
    if (type == "number") return(v)
    v <- sign(v) * floor(abs(v) + 0.5)
    return(if (all(is.na(v) | abs(v) < 2^31)) as.integer(v) else v)
  }
  if (type == "date") return(as.Date(substr(.dm_moment(x, pattern), 1, 10), format = "%Y-%m-%d"))
  if (type == "datetime") return(as.POSIXct(.dm_moment(x, pattern), format = "%Y-%m-%d %H:%M:%S", tz = "UTC"))
  if (kind %in% c("number", "integer", "boolean")) return(x != 0)
  words <- c(true = TRUE, false = FALSE, ja = TRUE, nej = FALSE, yes = TRUE, no = FALSE, sant = TRUE, falskt = FALSE, j = TRUE, n = FALSE, "1" = TRUE, "0" = FALSE, x = TRUE)
  unname(words[match(tolower(trimws(as.character(x))), names(words))])
}

# A value written as text, as one of the column's own type.
dm_value <- function(x, value, decimal = "comma") {
  type <- .dm_type_of(x)
  if (is.na(value) || !nzchar(trimws(value))) return(NA)
  if (type == "text") return(value)
  if (type == "integer") value <- as.character(trunc(.dm_number(value, decimal)))
  dm_as(value, type, decimal)
}
# A column as text with its numbers as they are written: 40, not 40.0.
dm_plain <- function(x) if (.dm_type_of(x) == "number") vapply(as.vector(unclass(x)), function(v) if (is.na(v)) NA_character_ else format(v, digits = 15, scientific = FALSE, trim = TRUE), character(1), USE.NAMES = FALSE) else dm_as(x, "text")
# Empty: no value, or only spaces.
dm_blank <- function(x) is.na(x) | trimws(dm_as(x, "text"), whitespace = " ") %in% ""
# A new row last, with the values given as text; its row name is the next number.
dm_add_row <- function(df, values = list()) {
  row <- df[NA_integer_, , drop = FALSE]
  row.names(row) <- as.character(max(0L, suppressWarnings(as.integer(row.names(df))), na.rm = TRUE) + 1L)
  for (n in names(values)) row[[n]] <- c(dm_value(df[[n]], values[[n]], "point"), row[[n]])[1]
  rbind(df, row)
}
# The columns of a data.frame joined to one text, an empty value as nothing.
dm_join <- function(df, sep = " ") do.call(paste, c(unname(lapply(df, function(x) { v <- dm_as(x, "text"); ifelse(is.na(v), "", v) })), sep = sep))
# Columns under each other: first all rows of the first column. Columns of different types become text.
dm_longer <- function(df, columns, names_to, values_to) {
  kinds <- unique(vapply(df[columns], .dm_type_of, character(1)))
  values <- lapply(unname(as.list(df[columns])), function(x) if (length(kinds) > 1 && !all(kinds %in% c("integer", "number"))) dm_as(x, "text") else x)
  out <- df[rep(seq_len(nrow(df)), length(columns)), setdiff(names(df), columns), drop = FALSE]
  out[[names_to]] <- rep(columns, each = nrow(df))
  out[[values_to]] <- do.call(c, values)
  row.names(out) <- NULL
  out
}
# A column's values as column names, one row for each of the others: numbers are summed, of other values the last is taken.
dm_wider <- function(df, names, values) {
  key <- dm_as(df[[names]], "text")
  x <- df[[values]]
  keep <- df[setdiff(base::names(df), c(names, values))]
  id <- if (ncol(keep)) do.call(paste, c(unname(lapply(keep, function(v) ifelse(is.na(v), "NA", paste0("=", dm_as(v, "text"))))), sep = "\r")) else rep("", nrow(df))
  row <- match(id, unique(id))
  out <- keep[!duplicated(row), , drop = FALSE]
  one <- function(i) {
    v <- x[i][!is.na(x[i])]
    if (!length(v)) x[NA_integer_] else if (is.numeric(v)) sum(v) else v[order(v, method = "radix")][length(v)]
  }
  for (k in sort(unique(key), method = "radix")) out[[k]] <- do.call(c, lapply(unique(row), function(r) one(which(row == r & key %in% k))))
  if (ncol(keep)) out <- out[do.call(order, c(unname(as.list(out[base::names(keep)])), list(na.last = FALSE, method = "radix"))), , drop = FALSE]
  row.names(out) <- NULL
  out
}
# Values around their mean in standard deviations, or from 0 to 1; 0 for all when they are the same.
dm_standard <- function(x, method = "zscore") {
  from <- if (method == "minmax") min(x, na.rm = TRUE) else mean(x, na.rm = TRUE)
  width <- if (method == "minmax") max(x, na.rm = TRUE) - from else stats::sd(x, na.rm = TRUE)
  (x - from) / (if (is.na(width) || width == 0) 1 else width)
}

# fun over x taken in the order of `by`, and its answers where the rows are.
dm_in_order <- function(x, by, fun) {
  i <- order(by, na.last = FALSE, method = "radix")
  fun(x[i])[order(i)]
}
dm_running <- function(x) ifelse(cumsum(!is.na(x)) == 0, NA, cumsum(ifelse(is.na(x), 0, x)))
# The mean of the last `window` values, or of those around when centered; NA until there are enough.
dm_moving <- function(x, window, centered = FALSE) {
  if (length(x) < window) rep(NA_real_, length(x)) else as.numeric(stats::filter(x, rep(1 / window, window), sides = if (centered) 2 else 1))
}
# The same period a year before; one that is there twice counts as its mean.
dm_year_before <- function(x, period) {
  k <- dm_period(period)
  v <- as.numeric(tapply(as.numeric(x), k, mean, na.rm = TRUE)[paste0(suppressWarnings(as.integer(substr(k, 1, 4))) - 1L, substring(k, 5))])
  v[is.nan(v)] <- NA
  v
}
# The place of every value: "min" as in sport, "dense" without gaps, "row" one each. An empty value has none, or the last with empty_last.
dm_rank <- function(x, method = "min", largest = TRUE, empty_last = FALSE) {
  sorted <- x[order(x, decreasing = largest, na.last = NA, method = "radix")]
  r <- switch(method, dense = match(x, unique(sorted)), row = order(order(x, decreasing = largest, na.last = TRUE, method = "radix")), match(x, sorted))
  if (!empty_last) r[is.na(x)] <- NA
  r
}
# Fills the gaps with the value before or after, the mean, the median or the most common value.
dm_fill <- function(x, how) {
  gap <- is.na(x) | dm_as(x, "text") %in% ""
  if (!any(gap) || all(gap)) return(x)
  if (how == "next") return(rev(dm_fill(rev(x), "previous")))
  if (how == "previous") {
    i <- cumsum(!gap)
    here <- gap & i > 0
    x[here] <- x[!gap][i[here]]
    return(x)
  }
  if (how == "mostcommon") {
    u <- unique(x[!gap][order(x[!gap], method = "radix")])
    x[gap] <- u[which.max(tabulate(match(x[!gap], u)))]
    return(x)
  }
  m <- if (how == "mean") mean(x[!gap]) else stats::median(x[!gap])
  x[gap] <- if (is.integer(x)) as.integer(floor(m + 0.5)) else m
  x
}
# New values for old ones: from and to are as long. The column keeps its type when it can hold them.
dm_recode <- function(x, from, to, keep = TRUE) {
  v <- dm_as(x, "text")
  i <- match(v, from)
  out <- ifelse(is.na(i), if (keep) v else NA_character_, to[i])
  same <- if (is.character(x)) out else dm_as(out, .dm_type_of(x))
  if (sum(is.na(same)) == sum(is.na(out))) same else out
}
dm_round <- function(x, decimals = 0, how = "round") {
  f <- 10^decimals
  s <- signif(x * f, 15)
  signif(switch(how, floor = floor(s), ceil = ceiling(s), trunc = trunc(s), sign(s) * floor(abs(s) + 0.5)) / f, 15)
}
# Classes with their limits as words: from the lower limits given, or `count` of the same width.
dm_classes <- function(x, breaks = NULL, count = 4) {
  whole <- is.integer(x)
  x <- as.numeric(x)
  if (is.null(breaks)) {
    lo <- min(x, na.rm = TRUE)
    step <- (max(x, na.rm = TRUE) - lo) / count
    if (step == 0) step <- 1
    unit <- 10^(floor(log10(step)) - 1)
    breaks <- signif(c(floor(lo / unit), floor((lo + step * seq_len(count - 1)) / unit + 0.5)) * unit, 12)
  }
  say <- function(v) vapply(v, function(n) format(signif(n, 10), digits = 10, scientific = FALSE, trim = TRUE), character(1))
  upper <- c(breaks[-1], NA)
  inside <- whole & breaks == round(breaks) & upper == round(upper)
  words <- c(paste0("<", say(breaks[1])), ifelse(is.na(upper), paste0(say(breaks), "\u2013"), paste0(say(breaks), "\u2013", say(ifelse(inside %in% TRUE, upper - 1, upper)))))
  words[findInterval(x, breaks) + 1]
}
# Whole days, weeks, months or years between two dates; negative when the second is the earlier.
dm_date_diff <- function(from, to, unit = "days") {
  a <- dm_as(from, "datetime")
  b <- dm_as(to, "datetime")
  if (length(b) == 1) b <- rep(b, length(a))
  days <- as.numeric(difftime(b, a, units = "days"))
  if (unit == "days") return(as.integer(trunc(days)))
  if (unit == "weeks") return(as.integer(trunc(days / 7)))
  lo <- as.POSIXlt(pmin(a, b), tz = "UTC")
  hi <- as.POSIXlt(pmax(a, b), tz = "UTC")
  clock <- function(d) d$hour * 3600 + d$min * 60 + d$sec
  months <- (hi$year - lo$year) * 12 + hi$mon - lo$mon - (hi$mday < lo$mday | (hi$mday == lo$mday & clock(hi) < clock(lo)))
  as.integer(ifelse(days >= 0, 1, -1) * if (unit == "years") floor(months / 12) else months)
}
dm_title <- function(x) gsub("(^|[\\s\\-/(])(\\p{L})", "\\1\\U\\2", tolower(x), perl = TRUE)
# Text whose UTF-8 was read as Windows-1252, made right again; other text is left as it is.
dm_fix_encoding <- function(x) {
  odd <- c(0x20AC, NA, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, NA, 0x017D, NA, NA, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, NA, 0x017E, 0x0178)
  vapply(x, function(s) {
    if (is.na(s) || !grepl("[\u00c2\u00c3\u00c5\u00c6\u00e2]", s)) return(as.character(s))
    code <- utf8ToInt(enc2utf8(s))
    at <- match(code, odd)
    code <- ifelse(is.na(at), code, at + 127)
    if (any(code > 255)) return(s)
    made <- rawToChar(as.raw(code))
    if (!validUTF8(made)) return(s)
    Encoding(made) <- "UTF-8"
    if (nchar(made) < nchar(s)) made else s
  }, character(1), USE.NAMES = FALSE)
}

# Hands the result of a Statistik tool to the page as JSON, without depending on jsonlite.
.dm_json_atom <- function(v) {
  if (is.na(v)) return("null")
  if (is.logical(v)) return(if (v) "true" else "false")
  if (is.numeric(v)) return(if (is.finite(v)) format(v, digits = 15, trim = TRUE) else "null")
  .dm_json_string(enc2utf8(as.character(v)))
}
.dm_json_value <- function(x) {
  if (is.null(x)) return("null")
  if (is.factor(x)) x <- as.character(x)
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0(.dm_json_atom(n), ":", .dm_json_value(x[[n]])), character(1)), collapse = ","), "}"))
  x <- unname(x)
  if (length(x) == 1) return(.dm_json_atom(x))
  paste0("[", paste(vapply(seq_along(x), function(i) .dm_json_atom(x[[i]]), character(1)), collapse = ","), "]")
}
.dm_stat_emit <- function(tabell, matt, start, slut) {
  kolumner <- lapply(as.list(tabell), function(k) { if (is.factor(k)) k <- as.character(k); if (length(k) == 1) list(k) else k })
  tabelltext <- paste0("{", paste(vapply(names(kolumner), function(n) {
    k <- kolumner[[n]]
    paste0(.dm_json_atom(n), ":[", paste(vapply(seq_along(k), function(i) .dm_json_atom(k[[i]]), character(1)), collapse = ","), "]")
  }, character(1)), collapse = ","), "}")
  cat(start, '{"tabell":', tabelltext, ',"matt":', .dm_json_value(matt), "}", slut, "
", sep = "")
  invisible(NULL)
}
