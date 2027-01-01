// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Statistics without code: each tool turns a form into ordinary R or Python code that the user sees and can take along,
 * runs it in the engine and brings back tables, key figures and plots. The code shown is what runs; only a line that
 * hands the result back to the page is added at run time. Same principle as Fråga: the form teaches the code.
 * Classification with more than two classes is a multinomial regression (R's nnet::multinom, Python's statsmodels MNLogit), and
 * a decision tree (R's rpart, Python's scikit-learn) classifies or predicts a number with its splits printed as rules; the
 * packages are fetched on first use like any other (engines/r/package-index, the Python components).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/stats', ['data/r-bridge', 'data/python-bridge'], (rBridge, pyBridge) => {
    const TOOLS = ['describe', 'trend', 'crosstab', 'correlation', 'test', 'regression', 'tree', 'cluster'];
    /** The kinds of regression: a number, two outcomes, or more than two classes. */
    const KINDS = ['linear', 'logistic', 'multinomial'];
    const TESTS = ['t_two', 't_one', 't_paired', 'wilcox', 'anova', 'kruskal'];
    const MARK = '@@DMSTAT@@'; const END = '@@END@@';
    const str = (s) => JSON.stringify(String(s));
    const vec = (list) => `c(${list.map(str).join(', ')})`;
    const pyl = (list) => `[${list.map(str).join(', ')}]`;
    const tick = (s) => '`' + String(s).replace(/`/g, '\\`') + '`';
    const nameOf = (ds) => (ds && (ds.shortName || ds.name)) || '';

    function needs(p, ...keys) { for (const k of keys) { const v = p[k]; if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) throw new Error(D.t(Array.isArray(v) ? 'stats.err.columns' : 'stats.err.field')); } }

    /** What explains the target: never the target itself. */
    const others = (p) => p.predictors.filter((x) => x !== p.target);

    // ---- R ------------------------------------------------------------------------------------------------------
    const R = {
      trend(p, ds) {
        return [`df <- dm_read(${str(nameOf(ds))})`,
          `d <- data.frame(period = dm_period(df[[${str(p.period)}]]), varde = as.numeric(df[[${str(p.value)}]]))`,
          'd <- d[!is.na(d$period) & !is.na(d$varde), ]',
          `g <- aggregate(varde ~ period, d, FUN = ${p.fn === 'sum' ? 'sum' : 'mean'})`,
          'g <- g[order(g$period), ]',
          'g$t <- seq_len(nrow(g))',
          'modell <- lm(varde ~ t, g)',
          'g$trend <- as.numeric(fitted(modell))',
          'resultat <- g[c("period", "varde", "trend")]',
          'matt <- list(n = nrow(g), lutning = unname(coef(modell)[2]), r2 = summary(modell)$r.squared)',
          'library(ggplot2)',
          `print(ggplot(g, aes(t, varde)) + geom_line(colour = dm_palette()[1]) + geom_line(aes(y = trend), linetype = "dashed") + labs(x = NULL, y = ${str(p.value)}) + theme_dataspatium())`].join('\n');
      },
      describe(p, ds) {
        const lines = [`df <- dm_read(${str(nameOf(ds))})`, `kolumner <- ${vec(p.columns)}`];
        const row = 'data.frame(kolumn = k, n = sum(!is.na(x)), saknas = sum(is.na(x)), medel = mean(x, na.rm = TRUE), sd = sd(x, na.rm = TRUE), min = min(x, na.rm = TRUE), q1 = unname(quantile(x, 0.25, na.rm = TRUE)), median = median(x, na.rm = TRUE), q3 = unname(quantile(x, 0.75, na.rm = TRUE)), max = max(x, na.rm = TRUE))';
        if (p.group) {
          lines.push(`grupper <- split(df, df[[${str(p.group)}]])`, 'resultat <- do.call(rbind, lapply(names(grupper), function(g) do.call(rbind, lapply(kolumner, function(k) {', '  x <- grupper[[g]][[k]]', `  cbind(grupp = g, ${row})`, '}))))');
        } else {
          lines.push('resultat <- do.call(rbind, lapply(kolumner, function(k) {', '  x <- df[[k]]', `  ${row}`, '}))');
        }
        lines.push('rownames(resultat) <- NULL', 'print(resultat)');
        if (p.columns.length === 1) {
          lines.push('library(ggplot2)', `p <- ggplot(df, aes(x = .data[[${str(p.columns[0])}]]${p.group ? `, fill = factor(.data[[${str(p.group)}]])` : ''})) + geom_histogram(bins = 30${p.group ? ', position = "identity", alpha = 0.6' : ''}) + labs(x = ${str(p.columns[0])}, y = "Antal"${p.group ? `, fill = ${str(p.group)}` : ''}) + theme_dataspatium()`, 'print(p)');
        }
        return lines.join('\n');
      },
      crosstab(p, ds) {
        const lines = [`df <- dm_read(${str(nameOf(ds))})`, `tabell <- table(df[[${str(p.row)}]], df[[${str(p.column)}]])`, 'print(tabell)'];
        if (p.percent === 'row') lines.push('andelar <- round(prop.table(tabell, 1) * 100, 1)', 'print(andelar)');
        if (p.percent === 'column') lines.push('andelar <- round(prop.table(tabell, 2) * 100, 1)', 'print(andelar)');
        lines.push('test <- chisq.test(tabell)', 'print(test)',
          `resultat <- as.data.frame.matrix(${p.percent === 'row' || p.percent === 'column' ? 'andelar' : 'tabell'})`, `resultat <- cbind(${str(p.row)} = rownames(resultat), resultat)`, 'rownames(resultat) <- NULL',
          'matt <- list(chi2 = unname(test$statistic), frihetsgrader = unname(test$parameter), p = test$p.value, sma = mean(test$expected < 5))',
          'library(ggplot2)', 'lang <- as.data.frame(tabell)',
          `p <- ggplot(lang, aes(x = Var1, y = Freq, fill = Var2)) + geom_col(position = "stack") + labs(x = ${str(p.row)}, y = "Antal", fill = ${str(p.column)}) + theme_dataspatium()`, 'print(p)');
        return lines.join('\n');
      },
      correlation(p, ds) {
        return [`df <- dm_read(${str(nameOf(ds))})`, `kolumner <- ${vec(p.columns)}`,
          `m <- cor(df[kolumner], use = "pairwise.complete.obs", method = ${str(p.method || 'pearson')})`, 'print(round(m, 3))',
          'resultat <- cbind(kolumn = rownames(m), as.data.frame(m))', 'rownames(resultat) <- NULL',
          'library(ggplot2)', 'lang <- as.data.frame(as.table(m))',
          'p <- ggplot(lang, aes(Var1, Var2, fill = Freq)) + geom_tile() + geom_text(aes(label = round(Freq, 2))) + labs(x = NULL, y = NULL, fill = "r") + theme_dataspatium()', 'print(p)'].join('\n');
      },
      test(p, ds) {
        const v = `df[[${str(p.value)}]]`; const g = `df[[${str(p.group)}]]`;
        const head = [`df <- dm_read(${str(nameOf(ds))})`];
        const htest = (call) => head.concat([`test <- ${call}`, 'print(test)',
          'resultat <- data.frame(statistika = unname(test$statistic), frihetsgrader = if (is.null(test$parameter)) NA else unname(test$parameter)[1], p = test$p.value, skattning = if (is.null(test$estimate)) NA else unname(test$estimate)[1], skattning2 = if (length(test$estimate) > 1) unname(test$estimate)[2] else NA, ci_lag = if (is.null(test$conf.int)) NA else test$conf.int[1], ci_hog = if (is.null(test$conf.int)) NA else test$conf.int[2])',
          'matt <- list(p = test$p.value)']);
        let out;
        switch (p.test) {
          case 't_one': out = htest(`t.test(${v}, mu = ${Number(p.mu) || 0})`); break;
          case 't_paired': out = htest(`t.test(${v}, df[[${str(p.value2)}]], paired = TRUE)`); break;
          case 'wilcox': out = htest(`wilcox.test(${v} ~ ${g}, conf.int = TRUE)`); break;
          case 'kruskal': out = htest(`kruskal.test(${v} ~ factor(${g}))`); break;
          case 'anova':
            out = head.concat([`modell <- aov(${v} ~ factor(${g}))`, 's <- summary(modell)[[1]]', 'print(s)',
              'resultat <- data.frame(kalla = c("Mellan grupper", "Inom grupper"), frihetsgrader = s[["Df"]], kvadratsumma = s[["Sum Sq"]], medelkvadrat = s[["Mean Sq"]], f = s[["F value"]], p = s[["Pr(>F)"]])',
              'matt <- list(p = s[["Pr(>F)"]][1], f = s[["F value"]][1])']);
            break;
          default: out = htest(`t.test(${v} ~ ${g})`); out[out.length - 1] = 'matt <- list(p = test$p.value, grupper = sub("^mean in group ", "", names(test$estimate)))';
        }
        if (p.group && p.test !== 't_one' && p.test !== 't_paired') {
          out.push('library(ggplot2)', `p <- ggplot(df, aes(x = factor(.data[[${str(p.group)}]]), y = .data[[${str(p.value)}]])) + geom_boxplot() + labs(x = ${str(p.group)}, y = ${str(p.value)}) + theme_dataspatium()`, 'print(p)');
        }
        return out.join('\n');
      },
      regression(p, ds) {
        const formula = `${tick(p.target)} ~ ${p.predictors.map(tick).join(' + ')}`;
        if (p.kind === 'multinomial') {
          // One set of coefficients per class against the first (the reference), and how often the model names the right class.
          return [`df <- dm_read(${str(nameOf(ds))})`, `df <- df[complete.cases(df[${vec([p.target].concat(p.predictors))}]), ]`,
            `df[[${str(p.target)}]] <- factor(df[[${str(p.target)}]])`, 'library(nnet)',
            `modell <- multinom(${formula}, data = df, trace = FALSE)`, 's <- summary(modell)', 'print(s)',
            'koef <- as.matrix(s$coefficients)', 'fel <- as.matrix(s$standard.errors)',
            `if (nlevels(df[[${str(p.target)}]]) == 2) { koef <- t(koef); fel <- t(fel); rownames(koef) <- rownames(fel) <- levels(df[[${str(p.target)}]])[2] }`,
            'z <- koef / fel',
            'resultat <- data.frame(klass = rep(rownames(koef), times = ncol(koef)), term = rep(colnames(koef), each = nrow(koef)), skattning = as.vector(koef), medelfel = as.vector(fel), statistika = as.vector(z), p = 2 * pnorm(-abs(as.vector(z))))',
            `forutsagt <- predict(modell, df)`,
            `matt <- list(n = nrow(df), aic = AIC(modell), traffsakerhet = mean(forutsagt == df[[${str(p.target)}]]), nivaer = levels(df[[${str(p.target)}]]))`,
            'library(ggplot2)',
            `korstabell <- as.data.frame(table(verklig = df[[${str(p.target)}]], forutsagt = forutsagt))`,
            'p <- ggplot(korstabell, aes(forutsagt, verklig, fill = Freq)) + geom_tile() + geom_text(aes(label = Freq)) + labs(x = "Förutsagd klass", y = "Verklig klass", fill = "Antal") + theme_dataspatium()',
            'print(p)'].join('\n');
        }
        const logistic = p.kind === 'logistic';
        const lines = [`df <- dm_read(${str(nameOf(ds))})`];
        if (logistic) lines.push(`df[[${str(p.target)}]] <- factor(df[[${str(p.target)}]])`);
        lines.push(logistic ? `modell <- glm(${formula}, data = df, family = binomial)` : `modell <- lm(${formula}, data = df)`, 's <- summary(modell)', 'print(s)',
          'koef <- s$coefficients',
          'resultat <- data.frame(term = rownames(koef), skattning = koef[, 1], medelfel = koef[, 2], statistika = koef[, 3], p = koef[, 4])', 'rownames(resultat) <- NULL',
          logistic ? `matt <- list(n = nobs(modell), aic = AIC(modell), avvikelse = deviance(modell), nivaer = levels(df[[${str(p.target)}]]))` : 'matt <- list(n = nobs(modell), r2 = s$r.squared, r2_justerat = s$adj.r.squared, residualfel = s$sigma)');
        lines.push('library(ggplot2)');
        if (logistic) lines.push('p <- ggplot(data.frame(sannolikhet = fitted(modell)), aes(sannolikhet)) + geom_histogram(bins = 30) + labs(x = "Anpassad sannolikhet", y = "Antal") + theme_dataspatium()');
        else lines.push('p <- ggplot(data.frame(anpassat = fitted(modell), residual = resid(modell)), aes(anpassat, residual)) + geom_point(alpha = 0.6) + geom_hline(yintercept = 0) + labs(x = "Anpassat värde", y = "Residual") + theme_dataspatium()');
        lines.push('print(p)');
        return lines.join('\n');
      },
      tree(p, ds) {
        const formula = `${tick(p.target)} ~ ${p.predictors.map(tick).join(' + ')}`;
        const depth = Math.max(1, Math.min(10, Math.trunc(Number(p.depth) || 4)));
        const lines = [`df <- dm_read(${str(nameOf(ds))})`, `df <- df[complete.cases(df[${vec([p.target].concat(p.predictors))}]), ]`];
        // A class to name, or a number to predict: the target's own type decides unless the form says.
        lines.push(`klassa <- ${p.kind === 'class' ? 'TRUE' : p.kind === 'number' ? 'FALSE' : `!is.numeric(df[[${str(p.target)}]])`}`,
          `if (klassa) df[[${str(p.target)}]] <- factor(df[[${str(p.target)}]])`, 'library(rpart)',
          `modell <- rpart(${formula}, data = df, method = if (klassa) "class" else "anova", control = rpart.control(maxdepth = ${depth}, cp = 0.01, minsplit = 2, minbucket = 1))`,
          'print(modell)',
          'vikt <- modell$variable.importance', 'if (is.null(vikt)) vikt <- c(ingen = 0)',
          'resultat <- data.frame(variabel = names(vikt), vikt = as.numeric(vikt) / max(sum(vikt), 1e-12))',
          `forutsagt <- predict(modell, df, type = if (klassa) "class" else "vector")`,
          `y <- df[[${str(p.target)}]]`,
          'matt <- if (klassa) list(n = nrow(df), traffsakerhet = mean(forutsagt == y), lov = sum(modell$frame$var == "<leaf>")) else list(n = nrow(df), r2 = 1 - sum((y - forutsagt)^2) / sum((y - mean(y))^2), lov = sum(modell$frame$var == "<leaf>"))',
          'library(ggplot2)',
          'p <- ggplot(resultat, aes(x = reorder(variabel, vikt), y = vikt)) + geom_col(fill = dm_palette()[1]) + coord_flip() + labs(x = NULL, y = "Betydelse") + theme_dataspatium()',
          'print(p)');
        return lines.join('\n');
      },
      cluster(p, ds) {
        const k = Math.max(2, Math.trunc(Number(p.k) || 3));
        const lines = [`df <- dm_read(${str(nameOf(ds))})`, `kolumner <- ${vec(p.columns)}`, 'hela <- complete.cases(df[kolumner])', 'x <- df[hela, kolumner, drop = FALSE]', 'set.seed(1)',
          `km <- kmeans(${p.scale === false ? 'x' : 'scale(x)'}, centers = ${k}, nstart = 10)`,
          `resultat <- data.frame(kluster = seq_len(${k}), antal = km$size, aggregate(x, list(km$cluster), mean)[, -1, drop = FALSE], check.names = FALSE)`, 'print(resultat)',
          'matt <- list(forklarad = km$betweenss / km$totss, n = nrow(x))'];
        if (p.save) lines.push('ut <- df[hela, ]', 'ut$kluster <- km$cluster', `dm_write(ut, ${str(p.saveName || nameOf(ds) + ' med kluster')})`);
        if (p.columns.length >= 2) {
          lines.push('library(ggplot2)', `p <- ggplot(cbind(x, kluster = factor(km$cluster)), aes(x = .data[[${str(p.columns[0])}]], y = .data[[${str(p.columns[1])}]], colour = kluster)) + geom_point() + labs(x = ${str(p.columns[0])}, y = ${str(p.columns[1])}) + theme_dataspatium()`, 'print(p)');
        }
        return lines.join('\n');
      },
    };

    // ---- Python -------------------------------------------------------------------------------------------------
    const Py = {
      trend(p, ds) {
        return ['import numpy as np', 'import pandas as pd', `df = dm_read(${str(nameOf(ds))})`,
          `d = pd.DataFrame({"period": dm_period(df[${str(p.period)}]), "varde": pd.to_numeric(df[${str(p.value)}], errors="coerce")}).dropna()`,
          `g = d.groupby("period", as_index=False)["varde"].${p.fn === 'sum' ? 'sum' : 'mean'}().sort_values("period")`,
          't = np.arange(1, len(g) + 1)',
          'lutning, start = np.polyfit(t, g["varde"].astype(float), 1)',
          'g["trend"] = start + lutning * t',
          'r = np.corrcoef(t, g["varde"].astype(float))[0, 1]',
          'resultat = g',
          'matt = {"n": int(len(g)), "lutning": float(lutning), "r2": float(r * r)}'].join('\n');
      },
      describe(p, ds) {
        const lines = ['import pandas as pd', `df = dm_read(${str(nameOf(ds))})`, `kolumner = ${pyl(p.columns)}`,
          'def rad(x, k):', '    return {"kolumn": k, "n": int(x.notna().sum()), "saknas": int(x.isna().sum()), "medel": x.mean(), "sd": x.std(), "min": x.min(), "q1": x.quantile(0.25), "median": x.median(), "q3": x.quantile(0.75), "max": x.max()}'];
        if (p.group) lines.push(`resultat = pd.DataFrame([{"grupp": str(g), **rad(d[k], k)} for g, d in df.groupby(${str(p.group)}) for k in kolumner])`);
        else lines.push('resultat = pd.DataFrame([rad(df[k], k) for k in kolumner])');
        lines.push('print(resultat)');
        if (p.columns.length === 1) lines.push('import matplotlib.pyplot as plt', 'fig, ax = plt.subplots()', `ax.hist(df[${str(p.columns[0])}].dropna(), bins=30)`, `ax.set_xlabel(${str(p.columns[0])})`, 'ax.set_ylabel("Antal")');
        return lines.join('\n');
      },
      crosstab(p, ds) {
        const lines = ['import pandas as pd', 'from scipy import stats', `df = dm_read(${str(nameOf(ds))})`, `tabell = pd.crosstab(df[${str(p.row)}], df[${str(p.column)}])`, 'print(tabell)'];
        if (p.percent === 'row') lines.push(`andelar = (pd.crosstab(df[${str(p.row)}], df[${str(p.column)}], normalize="index") * 100).round(1)`, 'print(andelar)');
        if (p.percent === 'column') lines.push(`andelar = (pd.crosstab(df[${str(p.row)}], df[${str(p.column)}], normalize="columns") * 100).round(1)`, 'print(andelar)');
        lines.push('chi2, pvarde, frihetsgrader, vantat = stats.chi2_contingency(tabell)', 'print("chi2", chi2, "p", pvarde)',
          `resultat = ${p.percent === 'row' || p.percent === 'column' ? 'andelar' : 'tabell'}.reset_index()`, 'resultat.columns = [str(c) for c in resultat.columns]', 'matt = {"chi2": float(chi2), "frihetsgrader": int(frihetsgrader), "p": float(pvarde), "sma": float((vantat < 5).mean())}',
          'tabell.plot(kind="bar", stacked=True)');
        return lines.join('\n');
      },
      correlation(p, ds) {
        return ['import pandas as pd', `df = dm_read(${str(nameOf(ds))})`, `kolumner = ${pyl(p.columns)}`, `m = df[kolumner].corr(method=${str(p.method || 'pearson')})`, 'print(m.round(3))',
          'resultat = m.reset_index().rename(columns={"index": "kolumn"})', 'import matplotlib.pyplot as plt', 'fig, ax = plt.subplots()', 'bild = ax.imshow(m, vmin=-1, vmax=1)', 'ax.set_xticks(range(len(kolumner)), kolumner)', 'ax.set_yticks(range(len(kolumner)), kolumner)', 'fig.colorbar(bild)'].join('\n');
      },
      test(p, ds) {
        const head = ['import pandas as pd', 'from scipy import stats', `df = dm_read(${str(nameOf(ds))})`];
        const v = str(p.value); const g = str(p.group);
        const two = [`par = [(k, d[${v}].dropna()) for k, d in df.groupby(${g})]`, 'par = [(k, x) for k, x in par if len(x)]', 'grupper = [x for _, x in par]'];
        // As R says it: two groups are compared, not the first two of many.
        const only = two.concat(['if len(grupper) != 2:', '    raise ValueError("grouping factor must have exactly 2 levels")']);
        const finish = (call, extra = '') => [`test = ${call}`, 'print(test)', `resultat = pd.DataFrame([{"statistika": float(test.statistic), "p": float(test.pvalue)${extra}}])`, 'matt = {"p": float(test.pvalue)}'];
        switch (p.test) {
          case 't_one': return head.concat(finish(`stats.ttest_1samp(df[${v}].dropna(), ${Number(p.mu) || 0})`)).join('\n');
          case 't_paired': return head.concat([`d = df[[${v}, ${str(p.value2)}]].dropna()`], finish(`stats.ttest_rel(d[${v}], d[${str(p.value2)}])`)).join('\n');
          case 'wilcox': return head.concat(only, finish('stats.mannwhitneyu(grupper[0], grupper[1])')).join('\n');
          case 'kruskal': return head.concat(two, finish('stats.kruskal(*grupper)')).join('\n');
          case 'anova': return head.concat(two, finish('stats.f_oneway(*grupper)')).join('\n');
          default: {
            const out = finish('stats.ttest_ind(grupper[0], grupper[1], equal_var=False)', ', "skattning": float(grupper[0].mean()), "skattning2": float(grupper[1].mean())');
            out[out.length - 1] = `matt = {"p": float(test.pvalue), "grupper": [str(k) for k, _ in par]}`;
            return head.concat(only, out).join('\n');
          }
        }
      },
      regression(p, ds) {
        const all = [p.target].concat(p.predictors);
        if (p.kind === 'multinomial') {
          return ['import numpy as np', 'import pandas as pd', 'import statsmodels.api as sm', `df = dm_read(${str(nameOf(ds))})`, `data = df[${pyl(all)}].dropna()`,
            `X = sm.add_constant(pd.get_dummies(data[${pyl(p.predictors)}], drop_first=True, prefix_sep="=", dtype=float))`,
            `y = pd.Categorical(data[${str(p.target)}].astype(str))`,
            'nivaer = [str(n) for n in y.categories]',
            'modell = sm.MNLogit(y.codes, X).fit(disp=0)', 'print(modell.summary())',
            'rader = []',
            'for j in range(modell.params.shape[1]):',
            '    for term in modell.params.index:',
            '        rader.append({"klass": nivaer[j + 1], "term": term, "skattning": float(modell.params.iloc[:, j][term]), "medelfel": float(modell.bse.iloc[:, j][term]), "statistika": float(modell.tvalues.iloc[:, j][term]), "p": float(modell.pvalues.iloc[:, j][term])})',
            'resultat = pd.DataFrame(rader)',
            'forutsagt = np.asarray(modell.predict(X)).argmax(axis=1)',
            'matt = {"n": int(modell.nobs), "aic": float(modell.aic), "traffsakerhet": float((forutsagt == y.codes).mean()), "nivaer": nivaer}'].join('\n');
        }
        const logistic = p.kind === 'logistic';
        const lines = ['import pandas as pd', 'import statsmodels.api as sm', `df = dm_read(${str(nameOf(ds))})`, `data = df[${pyl(all)}].dropna()`,
          `X = sm.add_constant(pd.get_dummies(data[${pyl(p.predictors)}], drop_first=True, prefix_sep="=", dtype=float))`];
        if (logistic) lines.push(`nivaer = sorted(data[${str(p.target)}].unique())`, `y = (data[${str(p.target)}] == nivaer[-1]).astype(float)`, 'modell = sm.Logit(y, X).fit(disp=0)');
        else lines.push(`modell = sm.OLS(data[${str(p.target)}].astype(float), X).fit()`);
        lines.push('print(modell.summary())', 'resultat = pd.DataFrame({"term": modell.params.index, "skattning": modell.params.values, "medelfel": modell.bse.values, "statistika": modell.tvalues.values, "p": modell.pvalues.values})',
          logistic ? 'matt = {"n": int(modell.nobs), "aic": float(modell.aic), "avvikelse": float(-2 * modell.llf), "nivaer": [str(n) for n in nivaer]}' : 'matt = {"n": int(modell.nobs), "r2": float(modell.rsquared), "r2_justerat": float(modell.rsquared_adj), "residualfel": float(modell.mse_resid ** 0.5)}');
        return lines.join('\n');
      },
      tree(p, ds) {
        const all = [p.target].concat(p.predictors);
        const depth = Math.max(1, Math.min(10, Math.trunc(Number(p.depth) || 4)));
        const classify = p.kind === 'class' ? 'True' : p.kind === 'number' ? 'False' : `not pd.api.types.is_numeric_dtype(data[${str(p.target)}])`;
        return ['import pandas as pd', 'from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor, export_text', `df = dm_read(${str(nameOf(ds))})`, `data = df[${pyl(all)}].dropna()`,
          `X = pd.get_dummies(data[${pyl(p.predictors)}], prefix_sep="=", dtype=float)`, `y = data[${str(p.target)}]`, `klassa = ${classify}`,
          `modell = (DecisionTreeClassifier if klassa else DecisionTreeRegressor)(max_depth=${depth}, random_state=1).fit(X, y.astype(str) if klassa else y.astype(float))`,
          'print(export_text(modell, feature_names=list(X.columns)))',
          'resultat = pd.DataFrame({"variabel": X.columns, "vikt": modell.feature_importances_}).sort_values("vikt", ascending=False)',
          'resultat = resultat[resultat["vikt"] > 0]',
          'matt = {"n": int(len(X)), "lov": int(modell.get_n_leaves()), ("traffsakerhet" if klassa else "r2"): float(modell.score(X, y.astype(str) if klassa else y.astype(float)))}'].join('\n');
      },
      cluster(p, ds) {
        const k = Math.max(2, Math.trunc(Number(p.k) || 3));
        const lines = ['import pandas as pd', 'from sklearn.cluster import KMeans', 'from sklearn.preprocessing import StandardScaler', `df = dm_read(${str(nameOf(ds))})`, `kolumner = ${pyl(p.columns)}`, 'x = df[kolumner].dropna()',
          `km = KMeans(n_clusters=${k}, n_init=10, random_state=1).fit(${p.scale === false ? 'x' : 'StandardScaler().fit_transform(x)'})`,
          'etiketter = pd.Series(km.labels_ + 1, index=x.index)', 'resultat = x.groupby(etiketter).mean().reset_index(names="kluster")', 'resultat.insert(1, "antal", etiketter.value_counts().sort_index().values)', 'print(resultat)',
          'matt = {"n": int(len(x))}'];
        if (p.save) lines.push('ut = df.loc[x.index].copy()', 'ut["kluster"] = etiketter', `dm_write(ut, ${str(p.saveName || nameOf(ds) + ' med kluster')})`);
        return lines.join('\n');
      },
    };

    const explains = (p) => { needs(p, 'target', 'predictors'); if (!others(p).length) throw new Error(D.t('stats.err.columns')); };
    const validate = {
      describe: (p) => needs(p, 'columns'),
      trend: (p) => needs(p, 'period', 'value'),
      crosstab: (p) => needs(p, 'row', 'column'),
      correlation: (p) => { needs(p, 'columns'); if (p.columns.length < 2) throw new Error(D.t('stats.err.two.columns')); },
      test: (p) => { needs(p, 'value'); if (p.test === 't_paired') needs(p, 'value2'); else if (p.test !== 't_one') needs(p, 'group'); },
      regression: explains,
      tree: explains,
      cluster: (p) => needs(p, 'columns'),
    };

    /**
     * The code for a filled-in form, as it is shown to the user.
     * @param {string} tool @param {any} params @param {any} dataset @param {'r'|'python'} [lang]
     */
    function code(tool, params, dataset, lang = 'r') {
      if (!validate[tool]) throw new Error('unknown tool ' + tool);
      validate[tool](params);
      if (params.predictors && validate[tool] === explains) params = Object.assign({}, params, { predictors: others(params) });
      return (lang === 'python' ? Py : R)[tool](params, dataset);
    }
    const TAILS = {
      r: (src) => `local({
${src}
.dm_stat_emit(resultat, if (exists("matt", inherits = FALSE)) matt else NULL, ${str(MARK)}, ${str(END)})
})`,
      python: (src) => `matt = None\n${src}\nimport json as _json\nprint(${str(MARK)} + _json.dumps({"tabell": resultat.astype(object).where(resultat.notna(), None).to_dict(orient="list"), "matt": matt}, default=str) + ${str(END)})`,
    };
    /** Rows and typed columns from the result's column lists. */
    function tableOf(raw) {
      const names = Object.keys(raw || {});
      const lists = names.map((n) => (Array.isArray(raw[n]) ? raw[n] : [raw[n]]));
      const size = lists.reduce((m, l) => Math.max(m, l.length), 0);
      const columns = names.map((name, i) => {
        const vals = lists[i].filter((v) => v !== null && v !== undefined);
        const numeric = vals.length > 0 && vals.every((v) => typeof v === 'number');
        const whole = numeric && vals.every((v) => Number.isInteger(v));
        return { name, type: numeric ? (whole ? 'integer' : 'number') : 'text' };
      });
      const rows = [];
      for (let r = 0; r < size; r++) rows.push(lists.map((l) => (l[r] === undefined ? null : l[r])));
      return { columns, rows };
    }
    /** One column described, in all or per group: the rows [group, n, missing, mean, sd, min, q1, median, q3, max] as R and Python give them (quantiles by R's type 7). @param {any} engine @param {string} column @param {string} group '' for none */
    async function describeColumn(engine, column, group) {
      const q = (/** @type {string} */ c) => `"${String(c).replace(/"/g, '""')}"`;
      const at = (/** @type {number} */ k) => { const h = `((n - 1) * ${k})`; return `sum(case i when ${h} / 4 then x * (1 - (${h} % 4) / 4.0) when ${h} / 4 + 1 then x * ((${h} % 4) / 4.0) else 0 end)`; };
      const res = await engine.exec(`with v as (select ${group ? q(group) : '0'} as g, case when typeof(${q(column)}) in ('integer', 'real') then ${q(column)} end as x from data${group ? ` where ${q(group)} is not null` : ''}),
w as (select g, x, row_number() over (partition by g order by x) - 1 as i, count(*) over (partition by g) as n, avg(x) over (partition by g) as m from v where x is not null),
s as (select g, count(*) as c, max(m) as mean, sum((x - m) * (x - m)) as ss, min(x) as low, ${at(1)} as q1, ${at(2)} as q2, ${at(3)} as q3, max(x) as high from w group by g),
t as (select g, count(*) as c from v group by g)
select t.g, coalesce(s.c, 0), t.c - coalesce(s.c, 0), s.mean, s.ss, s.low, s.q1, s.q2, s.q3, s.high from t left join s on s.g = t.g order by t.g`);
      const rows = res[0] ? res[0].values : []; if (!rows.length && !group) rows.push([0, 0, 0, null, null, null, null, null, null, null]);
      return rows.map((/** @type {any[]} */ r) => r.map((v, i) => (i === 4 ? (r[1] > 1 ? Math.sqrt(v / (r[1] - 1)) : null) : v)));
    }
    /**
     * Describes columns in the dataset's own engine, without R or Python: the table that `run` gives for describe (A3). tests/stats.test.js holds the two together.
     * @param {any} p the form's choices: columns and group @param {any} dataset @param {'r'|'python'} [lang] of the code that goes with the answer
     * @param {{keep?: Map<string, any[][]>, still?: () => boolean}} [options] `keep` has the columns reckoned already; `still` false ends it between two columns
     * @returns {Promise<any>} as `run`, or null when it was ended
     */
    async function describeHere(p, dataset, lang = 'r', options = {}) {
      const src = code('describe', p, dataset, lang); const datasets = D.require('data/datasets'); const { engine } = await datasets.ensureOpen(dataset.id); const keep = options.keep || new Map();
      const of = p.group ? (await datasets.columns(dataset.id)).find((/** @type {any} */ c) => c.name === p.group) : null; const named = (/** @type {any} */ v) => (of && of.type === 'boolean' ? (Number(v) ? 'TRUE' : 'FALSE') : String(v));
      const found = [];
      for (const column of p.columns) {
        const key = JSON.stringify([p.group || '', column]); if (!keep.has(key)) keep.set(key, await describeColumn(engine, column, p.group || ''));
        if (options.still && !options.still()) return null;
        found.push(/** @type {any[][]} */ (keep.get(key)));
      }
      const rows = /** @type {any[][]} */ ([]); for (let g = 0; g < (found[0] || []).length; g++) found.forEach((own, i) => rows.push([...(p.group ? [named(own[g][0])] : []), p.columns[i], ...own[g].slice(1)]));
      const names = [...(p.group ? ['grupp'] : []), 'kolumn', 'n', 'saknas', 'medel', 'sd', 'min', 'q1', 'median', 'q3', 'max'];
      return { code: src, lang, table: tableOf(Object.fromEntries(names.map((name, i) => [name, rows.map((r) => r[i])]))), values: {}, plots: [], output: '', datasets: [] };
    }
    /**
     * Runs a tool in the engine.
     * @param {string} tool @param {any} params @param {any} dataset @param {'r'|'python'} [lang] @param {{ask?: boolean}} [options] ask: false when nobody is there to be asked for a package
     * @returns {Promise<{code: string, table: {columns: any[], rows: any[][]}, values: any, plots: any[], output: string, datasets: any[], lang: string}>}
     */
    async function run(tool, params, dataset, lang = 'r', options = {}) {
      const src = code(tool, params, dataset, lang);
      const bridge = lang === 'python' ? pyBridge.bridge : rBridge.bridge;
      const res = await bridge.run(TAILS[lang](src), options);
      const failed = res.entries.find((e) => e.kind === 'error');
      // A package that could not be fetched (a refusal, no network) shows itself as a function R does not know.
      const lacking = failed && lang === 'r' && /could not find function|there is no package/.test(failed.text) ? D.require('engines/r/remote-packages').missing(D.require('engines/r/packages').referenced(src)) : [];
      if (lacking.length) throw Object.assign(new Error(D.t('stats.err.package', { names: lacking.join(', ') })), { lacking });
      if (failed && tool === 'trend' && /no rows to aggregate|expected non-empty vector/.test(failed.text)) throw new Error(D.t('stats.err.period'));
      if (failed) throw new Error(/exactly 2 levels|grouping factor/.test(failed.text) ? D.t('stats.err.two.groups') : failed.text);
      const text = res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
      const at = text.lastIndexOf(MARK);
      const stop = text.lastIndexOf(END);
      if (at < 0 || stop < at) throw new Error(D.t('stats.err.noresult'));
      const parsed = JSON.parse(text.slice(at + MARK.length, stop));
      return {
        code: src, lang, table: tableOf(parsed.tabell), values: parsed.matt || {},
        plots: res.entries.filter((e) => e.kind === 'plot'), datasets: res.entries.filter((e) => e.kind === 'dataset').map((e) => e.meta),
        output: (text.slice(0, at) + text.slice(stop + END.length)).trim(),
      };
    }
    return { TOOLS, TESTS, KINDS, code, run, describeHere, tableOf, MARK, END };
  });
})();
