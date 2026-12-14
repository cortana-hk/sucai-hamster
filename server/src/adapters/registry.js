class AdapterRegistry {
  constructor() {
    this.adapters = [];
  }

  register(adapter) {
    this.adapters.push(adapter);
    return this;
  }

  find(url) {
    return this.adapters.find((adapter) => adapter.match(url)) || null;
  }

  list() {
    return this.adapters.map((adapter) => ({ name: adapter.name, label: adapter.label }));
  }
}

module.exports = { AdapterRegistry };
