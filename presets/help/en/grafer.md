# Graphs

A graph is points (nodes) with connections (edges), for example who works with whom or how the parts of a building belong together.

## How to start

1. Drop a graph in *Import*: GraphML, GEXF, JSON or Cypher. If you have two tables, choose one of them in *Manage* and press
   *Make graph from tables*.
2. Go to *Process*. A large graph is first shown as an overview with one group per kind.
3. Double-click a group to open it. *Show neighbours* shows what is connected to the chosen node.
4. Click a node to see its facts on the right.

*Analyse* has two tabs for graphs. *Graph* calculates without code, for example which nodes are the most important and the shortest path
between two. *Cypher* asks questions in the language Cypher.

## The IFC model as a graph

A building model can also be shown as a graph: elements, spaces, systems and properties and how they belong together. It is in the tier
*Experimental*, under *Graph* in the model's view. If the model is on a Dataregium server you can query the server's graph in the same way.

## Good to know

- You can change the graph in *Process*: add, connect and delete nodes. Every change can be undone.
- Only a part of a large graph is drawn at a time. The calculations cover the whole graph.
- Where the nodes lie usually means nothing in itself. It is the connections that count.
- Neo4j is a source in *Import*. Queries from there only read.

## More help

[Searching](soka.md) and [Commands](kommandon.md).
