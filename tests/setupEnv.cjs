const path = require("path");

process.env.HST_CLUSTER_DB = path.join(__dirname, "fixtures", "hst_cluster.sqlite");
process.env.HST_CLUSTER_SAMPLES_DIR = path.join(__dirname, "fixtures", "cluster_samples");
process.env.SAMPLE_IMAGE_BASE_URL = "/cluster-samples";
